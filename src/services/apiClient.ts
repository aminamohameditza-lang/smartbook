/**
 * Unified API Client with Request & Response Interceptors
 * 
 * Provides:
 * 1. Consistent HTTP status code handling across login and data-fetching requests.
 * 2. Race condition detection and suppression: aborted, superseded, or out-of-order
 *    requests never display false error banners or "Incorrect Credentials" popups.
 * 3. Request deduplication for concurrent in-flight requests (GET and login).
 * 4. Extensible request and response interceptor pipeline.
 * 5. Distinct classification of genuine server failure statuses (401, 403, 404, 409, 429, 5xx)
 *    vs. transient network / race condition errors.
 */

import { getFirebaseAuth } from '../firebase';

export interface RequestConfig {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  body?: any;
  timeout?: number;
  signal?: AbortSignal;
  /**
   * If true, concurrent identical requests will share the same in-flight promise
   * to eliminate duplicate network traffic and race conditions.
   */
  deduplicate?: boolean;
  /**
   * Logical category / tag for tracking superseding requests (e.g. 'auth:login', 'db:state').
   * If a new request with the same tag is initiated, older in-flight requests are marked
   * as superseded so their responses cannot trigger state updates or error notifications.
   */
  tag?: string;
  /**
   * If true, suppresses calling the global error listener for this specific request.
   */
  skipErrorNotification?: boolean;
}

export interface ApiResponse<T = any> {
  data: T;
  status: number;
  statusText: string;
  headers: Headers;
  config: RequestConfig;
}

export class ApiError<T = any> extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly data?: T;
  public readonly isAuthError: boolean;
  public readonly isForbidden: boolean;
  public readonly isRateLimit: boolean;
  public readonly isNetworkError: boolean;
  public readonly isRaceCondition: boolean;
  public readonly isCanceled: boolean;
  public readonly url?: string;
  public readonly method?: string;
  public readonly timestamp: string;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    data?: T;
    url?: string;
    method?: string;
    isRaceCondition?: boolean;
    isCanceled?: boolean;
    isNetworkError?: boolean;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.data = params.data;
    this.url = params.url;
    this.method = params.method;
    this.isRaceCondition = !!params.isRaceCondition;
    this.isCanceled = !!params.isCanceled;
    this.isNetworkError = !!params.isNetworkError;
    this.isAuthError = params.status === 401;
    this.isForbidden = params.status === 403;
    this.isRateLimit = params.status === 429;
    this.timestamp = new Date().toISOString();

    // Maintain proper prototype chain
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export type RequestInterceptor = (config: RequestConfig) => RequestConfig | Promise<RequestConfig>;
export type ResponseSuccessInterceptor = (response: ApiResponse) => ApiResponse | Promise<ApiResponse>;
export type ResponseErrorInterceptor = (error: ApiError) => any;
export type GlobalErrorHandler = (error: ApiError) => void;

class InterceptorManager<T> {
  private handlers: Array<T | null> = [];

  public use(handler: T): number {
    this.handlers.push(handler);
    return this.handlers.length - 1;
  }

  public eject(id: number): void {
    if (this.handlers[id]) {
      this.handlers[id] = null;
    }
  }

  public getAll(): T[] {
    return this.handlers.filter((h): h is T => h !== null);
  }
}

export class ApiClient {
  private baseUrl: string;
  private inFlightRequests = new Map<string, Promise<ApiResponse<any>>>();
  private tagSequenceMap = new Map<string, number>();
  private globalErrorHandlers: GlobalErrorHandler[] = [];

  public interceptors = {
    request: new InterceptorManager<RequestInterceptor>(),
    response: {
      success: new InterceptorManager<ResponseSuccessInterceptor>(),
      error: new InterceptorManager<ResponseErrorInterceptor>()
    }
  };

  constructor(baseUrl?: string) {
    const envBase = ((import.meta as any)?.env?.VITE_API_BASE_URL || '').trim();
    this.baseUrl = baseUrl !== undefined ? baseUrl : envBase;
    this.setupDefaultInterceptors();
  }

  /**
   * Set or update base URL
   */
  public setBaseUrl(url: string) {
    this.baseUrl = url;
  }

  /**
   * Subscribe to genuine API errors (suppresses race conditions, aborted requests, and cancellations)
   */
  public onError(handler: GlobalErrorHandler): () => void {
    this.globalErrorHandlers.push(handler);
    return () => {
      this.globalErrorHandlers = this.globalErrorHandlers.filter(h => h !== handler);
    };
  }

  /**
   * Resolve fully-qualified URL
   */
  public resolveUrl(endpoint: string): string {
    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      return endpoint;
    }
    if (this.baseUrl) {
      const base = this.baseUrl.replace(/\/+$/, '');
      const path = endpoint.replace(/^\/+/, '');
      return `${base}/${path}`;
    }
    if (typeof window !== 'undefined' && window.location?.origin && window.location.origin.startsWith('http')) {
      return `${window.location.origin}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    }
    return `http://localhost:3000${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  }

  /**
   * Install standard request and response interceptors
   */
  private setupDefaultInterceptors() {
    // 1. Default Request Interceptor: set headers and session tokens
    this.interceptors.request.use(async (config) => {
      const headers = { ...(config.headers || {}) };
      if (!headers['Content-Type'] && config.body && typeof config.body === 'object') {
        headers['Content-Type'] = 'application/json';
      }

      // Attach active Firebase ID token if a Firebase session is active
      const currentFbUser = getFirebaseAuth()?.currentUser;
      if (!headers['Authorization'] && currentFbUser) {
        try {
          const fbIdToken = await currentFbUser.getIdToken();
          if (fbIdToken) {
            headers['Authorization'] = `Bearer ${fbIdToken}`;
          }
          if (!headers['x-user-id'] && currentFbUser.uid) {
            headers['x-user-id'] = currentFbUser.uid;
          }
        } catch {
          // Ignore transient Firebase token fetch failures; storage fallbacks below still apply
        }
      }

      // Attach auth token & user ID if available in local storage
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          let token = localStorage.getItem('mile_pos_auth_token') || localStorage.getItem('supabase.auth.token');
          if (!token) {
            const sbAuth = localStorage.getItem('mile_pos_sb_auth');
            if (sbAuth) {
              const parsed = JSON.parse(sbAuth);
              token = parsed.access_token || parsed.token;
            }
          }
          if (token && !headers['Authorization']) {
            headers['Authorization'] = `Bearer ${token}`;
          }
          if (!headers['x-user-id']) {
            let userId = localStorage.getItem('mile_pos_current_user_id');
            if (!userId) {
              const rawSess =
                localStorage.getItem('milemarket_user_session') ||
                localStorage.getItem('mile_pos_user_session');
              if (rawSess) {
                const parsedSess = JSON.parse(rawSess);
                if (parsedSess && parsedSess.id) {
                  userId = String(parsedSess.id);
                }
              }
            }
            if (userId) {
              headers['x-user-id'] = userId;
            }
          }
        } catch {
          // Ignore storage restrictions
        }
      }
      return { ...config, headers };
    });

    // 2. Default Response Interceptor: validate HTTP status codes consistently
    this.interceptors.response.success.use((response) => {
      // 2xx status codes represent genuine success
      return response;
    });

    // 3. Default Response Error Interceptor: transform failures and distinguish genuine errors from race conditions
    this.interceptors.response.error.use((error: ApiError) => {
      // If error is genuine and not a race condition, notify registered global error handlers
      if (!error.isRaceCondition && !error.isCanceled && (error.status >= 400 || error.isNetworkError)) {
        for (const handler of this.globalErrorHandlers) {
          try {
            handler(error);
          } catch (e) {
            console.warn('[ApiClient] Global error handler exception:', e);
          }
        }
      }
      return Promise.reject(error);
    });
  }

  /**
   * Main request execution method with full interceptor pipeline and race condition suppression
   */
  public async request<T = any>(endpoint: string, config: RequestConfig = {}): Promise<ApiResponse<T>> {
    const method = config.method || 'GET';
    const tag = config.tag || `${method}:${endpoint}`;
    
    // Request deduplication key for in-flight requests
    const dedupeKey = (config.deduplicate ?? (method === 'GET')) 
      ? `${method}:${endpoint}:${JSON.stringify(config.body || {})}`
      : null;

    if (dedupeKey && this.inFlightRequests.has(dedupeKey)) {
      return this.inFlightRequests.get(dedupeKey) as Promise<ApiResponse<T>>;
    }

    // Increment sequence number for this tag
    const currentSeq = (this.tagSequenceMap.get(tag) || 0) + 1;
    this.tagSequenceMap.set(tag, currentSeq);

    const requestPromise = (async () => {
      // Run request interceptors
      let finalConfig: RequestConfig = { ...config, method };
      for (const interceptor of this.interceptors.request.getAll()) {
        finalConfig = await interceptor(finalConfig);
      }
      finalConfig.method = finalConfig.method || method;

      const fullUrl = this.resolveUrl(endpoint);
      const controller = new AbortController();
      let timeoutId: any = null;

      if (finalConfig.timeout && finalConfig.timeout > 0) {
        timeoutId = setTimeout(() => {
          controller.abort();
        }, finalConfig.timeout);
      }

      // Link external signal if provided
      if (finalConfig.signal) {
        if (finalConfig.signal.aborted) {
          controller.abort();
        } else {
          finalConfig.signal.addEventListener('abort', () => controller.abort());
        }
      }

      try {
        const fetchOptions: RequestInit = {
          method: finalConfig.method,
          headers: finalConfig.headers,
          signal: controller.signal
        };

        if (finalConfig.body !== undefined) {
          fetchOptions.body = typeof finalConfig.body === 'object' && !(finalConfig.body instanceof FormData)
            ? JSON.stringify(finalConfig.body)
            : finalConfig.body;
        }

        const rawResponse = await fetch(fullUrl, fetchOptions);

        if (timeoutId) clearTimeout(timeoutId);

        // Check if this request was superseded by a newer request with the same tag
        const latestSeq = this.tagSequenceMap.get(tag) || 0;
        const isSuperseded = currentSeq < latestSeq;

        // Parse response body safely
        let responseData: any = null;
        const contentType = rawResponse.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          try {
            responseData = await rawResponse.json();
          } catch {
            responseData = null;
          }
        } else {
          try {
            responseData = await rawResponse.text();
          } catch {
            responseData = null;
          }
        }

        // Check if request was superseded during response reading
        if (isSuperseded) {
          const raceError = new ApiError({
            message: `Request for ${tag} was superseded by a newer request`,
            status: 0,
            code: 'RACE_CONDITION_SUPERSEDED',
            url: fullUrl,
            method: finalConfig.method,
            isRaceCondition: true,
            isCanceled: true
          });
          // Reject via response error interceptors
          let interceptedError: any = raceError;
          for (const handler of this.interceptors.response.error.getAll()) {
            try {
              interceptedError = await handler(interceptedError);
            } catch (err: any) {
              interceptedError = err;
            }
          }
          return Promise.reject(interceptedError);
        }

        const apiResponse: ApiResponse<T> = {
          data: responseData,
          status: rawResponse.status,
          statusText: rawResponse.statusText,
          headers: rawResponse.headers,
          config: finalConfig
        };

        // Check for HTTP failure status codes
        if (!rawResponse.ok) {
          let errorCode = 'HTTP_ERROR';
          let errorMessage = 'An error occurred while processing the request';

          if (rawResponse.status === 401) {
            errorCode = 'UNAUTHORIZED';
            errorMessage = responseData?.error || responseData?.message || 'Invalid email/username or password';
          } else if (rawResponse.status === 403) {
            errorCode = 'FORBIDDEN';
            errorMessage = responseData?.error || responseData?.message || 'Staff account is inactive. Please contact your Super Administrator.';
          } else if (rawResponse.status === 404) {
            errorCode = 'NOT_FOUND';
            errorMessage = responseData?.error || responseData?.message || 'Requested resource not found';
          } else if (rawResponse.status === 409) {
            errorCode = 'CONFLICT';
            errorMessage = responseData?.error || responseData?.message || 'Resource conflict or duplicate account';
          } else if (rawResponse.status === 429) {
            errorCode = 'RATE_LIMITED';
            errorMessage = responseData?.error || responseData?.message || 'Too many requests. Please try again shortly.';
          } else if (rawResponse.status >= 500) {
            errorCode = 'SERVER_ERROR';
            errorMessage = responseData?.error || responseData?.message || 'Internal server error occurred';
          }

          const apiError = new ApiError({
            message: errorMessage,
            status: rawResponse.status,
            code: errorCode,
            data: responseData,
            url: fullUrl,
            method: finalConfig.method,
            isRaceCondition: false
          });

          // Run error interceptors
          let currentError: any = apiError;
          for (const handler of this.interceptors.response.error.getAll()) {
            try {
              currentError = await handler(currentError);
            } catch (err: any) {
              currentError = err;
            }
          }
          return Promise.reject(currentError);
        }

        // Run success interceptors
        let currentResp = apiResponse;
        for (const handler of this.interceptors.response.success.getAll()) {
          currentResp = await handler(currentResp);
        }
        return currentResp;

      } catch (err: any) {
        if (timeoutId) clearTimeout(timeoutId);

        // Detect AbortError or race condition cancellation
        const isAbort = err?.name === 'AbortError' || err?.message?.includes('aborted');
        const latestSeq = this.tagSequenceMap.get(tag) || 0;
        const isSuperseded = currentSeq < latestSeq;
        const isRace = isAbort || isSuperseded;

        const apiError = new ApiError({
          message: isRace
            ? 'Request was canceled or superseded'
            : (err?.message || 'Network connection offline or server unreachable'),
          status: 0,
          code: isRace ? 'RACE_CONDITION' : 'NETWORK_ERROR',
          url: fullUrl,
          method: finalConfig.method,
          isRaceCondition: isRace,
          isCanceled: isAbort,
          isNetworkError: !isRace
        });

        // Run error interceptors
        let currentError: any = apiError;
        for (const handler of this.interceptors.response.error.getAll()) {
          try {
            currentError = await handler(currentError);
          } catch (e: any) {
            currentError = e;
          }
        }
        return Promise.reject(currentError);
      } finally {
        if (dedupeKey) {
          this.inFlightRequests.delete(dedupeKey);
        }
      }
    })();

    if (dedupeKey) {
      this.inFlightRequests.set(dedupeKey, requestPromise);
    }

    return requestPromise;
  }

  // Convenience HTTP methods
  public get<T = any>(endpoint: string, config?: Omit<RequestConfig, 'method'>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...config, method: 'GET' });
  }

  public post<T = any>(endpoint: string, body?: any, config?: Omit<RequestConfig, 'method' | 'body'>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...config, method: 'POST', body });
  }

  public put<T = any>(endpoint: string, body?: any, config?: Omit<RequestConfig, 'method' | 'body'>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...config, method: 'PUT', body });
  }

  public delete<T = any>(endpoint: string, config?: Omit<RequestConfig, 'method'>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...config, method: 'DELETE' });
  }

  /**
   * Unified Authentication Endpoints
   */
  public auth = {
    /**
     * Authoritatively register business owner on backend
     */
    register: async (data: {
      fullName: string;
      businessName: string;
      phone: string;
      email: string;
      password: string;
      country?: string;
    }) => {
      return this.post<{
        success: boolean;
        user?: any;
        branch?: any;
        settings?: any;
        token?: string;
        error?: string;
        errorCode?: string;
      }>('/api/auth/register', data, {
        tag: 'auth:register',
        deduplicate: true
      });
    },

    /**
     * Authenticate staff via backend server with race condition suppression
     */
    login: async (credentials: { identifier: string; password: string }) => {
      return this.post<{
        success: boolean;
        user?: any;
        token?: string;
        error?: string;
        errorCode?: string;
      }>('/api/auth/login', credentials, {
        tag: 'auth:login',
        deduplicate: true
      });
    },

    /**
     * Verify session with backend server
     */
    verify: async (userId?: string) => {
      return this.post<{
        success: boolean;
        user?: any;
        error?: string;
      }>('/api/auth/verify', { userId }, {
        tag: 'auth:verify',
        deduplicate: true
      });
    },

    /**
     * Verify Super Admin email address using cryptographic token
     */
    verifyEmail: async (token: string) => {
      return this.post<{
        success: boolean;
        message: string;
        user?: any;
        errorCode?: string;
      }>('/api/auth/verify-email', { token }, {
        tag: 'auth:verify-email'
      });
    },

    /**
     * Resend verification email with rate limit protection
     */
    resendVerification: async (email: string) => {
      return this.post<{
        success: boolean;
        message: string;
        retryAfterSeconds?: number;
      }>('/api/auth/resend-verification', { email }, {
        tag: 'auth:resend-verification'
      });
    },

    /**
     * Request password reset instructions
     */
    forgotPassword: async (email: string) => {
      return this.post<{
        success: boolean;
        message: string;
        retryAfterSeconds?: number;
        directResetToken?: string;
        directResetUrl?: string;
        isSimulatedEmail?: boolean;
        accountFound?: boolean;
        suggestRegistration?: boolean;
        userEmail?: string;
        userName?: string;
        userPhone?: string;
        emailDelivery?: {
          provider?: string;
          sentLive?: boolean;
          messageId?: string;
        };
      }>('/api/auth/forgot-password', { email }, {
        tag: 'auth:forgot-password'
      });
    },

    /**
     * Request password reset via SMS OTP
     */
    requestSmsReset: async (identifier: string) => {
      return this.post<{
        success: boolean;
        message: string;
        phoneMasked?: string;
        directResetToken?: string;
        smsSent?: boolean;
      }>('/api/auth/reset-password/sms', { identifier }, {
        tag: 'auth:reset-sms'
      });
    },

    /**
     * Verify SMS OTP code to obtain password reset authorization
     */
    verifySmsOtpReset: async (identifier: string, otpCode: string) => {
      return this.post<{
        success: boolean;
        message: string;
        resetToken?: string;
        email?: string;
      }>('/api/auth/reset-password/verify-otp', { identifier, otpCode }, {
        tag: 'auth:verify-sms-otp'
      });
    },

    /**
     * Validate password reset token
     */
    validateResetToken: async (token: string) => {
      return this.get<{
        valid: boolean;
        message: string;
        email?: string;
        errorCode?: string;
      }>(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`, {
        tag: 'auth:validate-reset-token'
      });
    },

    /**
     * Complete password reset with new password
     */
    resetPassword: async (params: { token: string; newPassword: string }) => {
      return this.post<{
        success: boolean;
        message: string;
        errorCode?: string;
      }>('/api/auth/reset-password', params, {
        tag: 'auth:reset-password'
      });
    }
  };

  /**
   * Unified Database Persistence & Sync Endpoints
   */
  public db = {
    getState: async (businessId?: string) => {
      const query = businessId ? `?businessId=${encodeURIComponent(businessId)}` : '';
      return this.get<{ success: boolean; db?: any; error?: string }>(`/api/db/state${query}`, {
        tag: 'db:state',
        deduplicate: true,
        headers: businessId ? { 'x-business-id': businessId } : undefined
      });
    },

    sync: async (db: any, businessId?: string) => {
      const bId = businessId || db?.settings?.businessId;
      return this.post<{ success: boolean; db?: any; error?: string }>('/api/db/sync', { db, businessId: bId }, {
        tag: 'db:sync',
        deduplicate: false,
        headers: bId ? { 'x-business-id': bId } : undefined
      });
    },

    reset: async (businessId: string, userId: string, confirmPassword: string) => {
      return this.post<{ success: boolean; message?: string; db?: any; error?: string }>('/api/db/reset', {
        businessId,
        userId,
        confirmPassword
      }, {
        tag: 'db:reset'
      });
    },

    health: async () => {
      return this.get<any>('/api/health', {
        tag: 'db:health',
        deduplicate: true
      });
    },

    backup: async (reason: string = 'Manual trigger') => {
      return this.post<{ success: boolean; backupName?: string }>('/api/db/backup', { reason }, {
        tag: 'db:backup'
      });
    },

    getBackups: async () => {
      return this.get<{ success: boolean; backups: any[] }>('/api/db/backups', {
        tag: 'db:backups',
        deduplicate: true
      });
    },

    restore: async (fileName: string) => {
      return this.post<{ success: boolean; message: string; db?: any }>('/api/db/restore', { fileName }, {
        tag: 'db:restore'
      });
    }
  };

  /**
   * Branch Management Endpoints (/api/branches)
   */
  public branches = {
    list: async (businessId?: string) => {
      const query = businessId ? `?businessId=${encodeURIComponent(businessId)}` : '';
      return this.get<{ success: boolean; branches: any[]; error?: string }>(`/api/branches${query}`, {
        tag: 'branches:list',
        deduplicate: true,
        headers: businessId ? { 'x-business-id': businessId } : undefined
      });
    },
    save: async (branch: any, businessId?: string) => {
      const bId = businessId || branch?.businessId;
      return this.post<{ success: boolean; branch?: any; error?: string }>('/api/branches', { branch, businessId: bId }, {
        tag: 'branches:save',
        headers: bId ? { 'x-business-id': bId } : undefined
      });
    },
    update: async (id: string, branch: any, businessId?: string) => {
      const bId = businessId || branch?.businessId;
      return this.put<{ success: boolean; branch?: any; error?: string }>(`/api/branches/${encodeURIComponent(id)}`, { branch, businessId: bId }, {
        tag: `branches:update:${id}`,
        headers: bId ? { 'x-business-id': bId } : undefined
      });
    },
    delete: async (id: string, businessId?: string) => {
      return this.delete<{ success: boolean; message?: string; error?: string }>(`/api/branches/${encodeURIComponent(id)}`, {
        tag: `branches:delete:${id}`,
        headers: businessId ? { 'x-business-id': businessId } : undefined
      });
    }
  };

  /**
   * Super Admin Diagnostics & Reconciliation Endpoints
   */
  public admin = {
    reconcileUsers: async () => {
      return this.post<{
        success: boolean;
        auditedCount: number;
        normalizedCount: number;
        missingFirebaseUid: Array<{ id: string; email: string; name: string; role: string }>;
        uidMismatches: Array<{ id: string; uid?: string; firebaseUid?: string; email: string }>;
      }>('/api/auth/reconcile-staff', {}, { tag: 'admin:reconcile-users' });
    }
  };

  /**
   * Automated Daily Business Reports (PDF Delivery to Super Admin)
   */
  public dailyReports = {
    getConfig: async (businessId?: string, userId?: string) => {
      const bId = businessId ? `?businessId=${encodeURIComponent(businessId)}` : '';
      return this.get<{
        success: boolean;
        businessId: string;
        businessName: string;
        schedule: string;
        scheduledTimeEAT: string;
        timezone: string;
        enabled: boolean;
        recipient: {
          authorized: boolean;
          primaryEmail?: string;
          primaryName?: string;
          additionalRecipients: string[];
          error?: string;
        };
        allSuperAdmins: Array<{
          id: string;
          name: string;
          email: string;
          emailVerified: boolean;
          active: boolean;
        }>;
        emailProvider: string;
        emailConfigured: boolean;
        fromEmail: string;
        lastDelivery: any;
      }>(`/api/reports/daily/config${bId}`, {
        tag: 'dailyReports:config',
        headers: userId ? { 'x-user-id': userId } : undefined
      });
    },

    updateConfig: async (params: {
      businessId?: string;
      userId?: string;
      primarySuperAdminEmail?: string;
      additionalRecipients?: string[];
      enabled?: boolean;
    }) => {
      return this.post<{
        success: boolean;
        message: string;
        config: any;
        error?: string;
      }>('/api/reports/daily/config', params, {
        tag: 'dailyReports:update-config',
        headers: params.userId ? { 'x-user-id': params.userId } : undefined
      });
    },

    sendTestEmail: async (businessId?: string, userId?: string) => {
      return this.post<{
        success: boolean;
        message?: string;
        record?: any;
        error?: string;
      }>('/api/reports/daily/test-email', { businessId, userId }, {
        tag: 'dailyReports:test-email',
        headers: userId ? { 'x-user-id': userId } : undefined
      });
    },

    getHistory: async (businessId?: string) => {
      const bId = businessId ? `?businessId=${encodeURIComponent(businessId)}` : '';
      return this.get<{
        success: boolean;
        history: any[];
        error?: string;
      }>(`/api/reports/daily/history${bId}`, {
        tag: 'dailyReports:history',
        deduplicate: true
      });
    },

    retryDelivery: async (id: string, userId?: string) => {
      return this.post<{
        success: boolean;
        record?: any;
        error?: string;
      }>(`/api/reports/daily/retry/${encodeURIComponent(id)}`, { userId }, {
        tag: 'dailyReports:retry',
        headers: userId ? { 'x-user-id': userId } : undefined
      });
    },

    downloadPdfUrl: (id: string) => {
      return `/api/reports/daily/download/${encodeURIComponent(id)}`;
    }
  };
}

// Global singleton instance
export const apiClient = new ApiClient();
