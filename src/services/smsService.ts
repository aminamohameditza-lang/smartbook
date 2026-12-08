/**
 * SMS Management Service
 * 
 * Provides GSM 7-bit & Unicode segment calculations, phone normalization,
 * and dual-transport backend delivery:
 * 1. Primary: Supabase Edge Function (`send-sms`) via `supabase.functions.invoke`
 * 2. Secondary/Local: Express Server Proxy (`/api/sms/send`)
 * 
 * NEVER sends SMS directly from client to provider.
 * NEVER exposes provider passwords in client code.
 */

import { getSupabaseClient } from '../lib/supabaseClient';

export interface SmsSegmentCalculation {
  charCount: number;
  chars: number; // Backwards-compatible alias for charCount
  segments: number;
  isUnicode: boolean;
  charsRemainingInSegment: number;
  maxCharsPerSegment: number;
}

export interface SendSmsPayload {
  recipient?: string;
  recipients?: string[];
  message: string;
  senderId?: string;
  branchId?: string;
  initiatedBy?: {
    id: string;
    name: string;
  };
}

export interface SendSmsResponse {
  success: boolean;
  status: 'Sent' | 'Failed' | 'Pending';
  messageId?: string;
  recipientCount: number;
  recipients?: string[];
  provider: string;
  providerResponse?: string;
  error?: string;
  configured?: boolean;
  outboundIpUsed?: string;
}

export interface OutboundIpStatus {
  staticOutboundIpv4: string;
  isIpv4: boolean;
  verifiedAt: string;
  sourceReflector: string;
  success?: boolean;
  error?: string;
  endpoint?: string;
  summary?: string;
  providerWhitelistingGuidance?: {
    provider: string;
    whitelistingRequired: boolean;
    actionRequired: string;
  };
}

export interface ServerIpStatusReport {
  productionEnvironment: string;
  backendHostingProvider: string;
  outboundPublicIpv4: string;
  isIpv4: boolean;
  isStatic: boolean;
  isDedicated: boolean;
  ipType: string;
  canSafelyWhitelist: boolean;
  whitelistStatus: string;
  readyForIpWhitelisting: boolean;
  whitelistingEligibility: string;
  whitelistingRecommendation?: string;
  whitelistingWarning?: string | null;
  smsGatewayConfigStatus?: any;
  auditDetails?: any;
  recommendedArchitecture?: any;
}

export interface SmsConnectionTestResult {
  connected: boolean;
  status: 'Connected' | 'Not Connected';
  provider: string;
  reason: string;
  httpStatus?: number;
  outboundIpUsed?: string;
}

export interface SmsProxyConfig {
  proxyUrl?: string;
  apiKey?: string;
  defaultSenderId?: string;
}

/**
 * Standard GSM 03.38 7-bit character set check
 */
const GSM_7BIT_REGEX = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

/**
 * Calculates characters, segment count, and encoding (GSM 7-bit vs UCS-2 Unicode)
 */
export function calculateSmsSegments(message: string): SmsSegmentCalculation {
  const text = message || '';
  const charCount = text.length;

  if (charCount === 0) {
    return {
      charCount: 0,
      chars: 0,
      segments: 0,
      isUnicode: false,
      charsRemainingInSegment: 160,
      maxCharsPerSegment: 160
    };
  }

  const isUnicode = !GSM_7BIT_REGEX.test(text);

  if (isUnicode) {
    // Unicode: 70 characters for 1 segment, 67 characters per segment for multi-part
    if (charCount <= 70) {
      return {
        charCount,
        chars: charCount,
        segments: 1,
        isUnicode: true,
        charsRemainingInSegment: 70 - charCount,
        maxCharsPerSegment: 70
      };
    }
    const segments = Math.ceil(charCount / 67);
    const charsRemainingInSegment = segments * 67 - charCount;
    return {
      charCount,
      chars: charCount,
      segments,
      isUnicode: true,
      charsRemainingInSegment,
      maxCharsPerSegment: 67
    };
  }

  // GSM 7-bit: 160 characters for 1 segment, 153 characters per segment for multi-part
  if (charCount <= 160) {
    return {
      charCount,
      chars: charCount,
      segments: 1,
      isUnicode: false,
      charsRemainingInSegment: 160 - charCount,
      maxCharsPerSegment: 160
    };
  }

  const segments = Math.ceil(charCount / 153);
  const charsRemainingInSegment = segments * 153 - charCount;
  return {
    charCount,
    chars: charCount,
    segments,
    isUnicode: false,
    charsRemainingInSegment,
    maxCharsPerSegment: 153
  };
}

/**
 * Normalizes phone number into international E.164 without plus: 255XXXXXXXXX
 */
export function normalizePhoneNumber(raw: string): string | null {
  if (!raw) return null;
  let cleaned = String(raw).replace(/[\s\-\(\)\.]/g, '');
  if (cleaned.startsWith('+')) cleaned = cleaned.substring(1);

  // Local Tanzania mobile: 07XXXXXXXX or 06XXXXXXXX -> 2557XXXXXXXX
  if (/^0[67]\d{8}$/.test(cleaned)) {
    return `255${cleaned.substring(1)}`;
  }
  // Already starting with 255
  if (/^255[67]\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  // Generic 10-15 digit phone
  if (/^\d{10,15}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

/**
 * Sends SMS via Supabase Edge Function `send-sms` with fallback to server proxy `/api/sms/send`
 */
export async function dispatchSms(payload: SendSmsPayload): Promise<SendSmsResponse> {
  const supabase = getSupabaseClient();

  // Try Supabase Edge Function first if client is available
  if (supabase) {
    try {
      const { data, error } = await supabase.functions.invoke('send-sms', {
        body: payload
      });

      if (!error && data) {
        return {
          success: Boolean(data.success),
          status: data.success ? 'Sent' : 'Failed',
          messageId: data.messageId,
          recipientCount: data.recipientCount || (payload.recipients?.length || 1),
          recipients: data.recipients,
          provider: data.provider || 'Supabase Edge (180.179.218.150)',
          providerResponse: data.providerResponse || (typeof data === 'string' ? data : JSON.stringify(data)),
          error: data.error,
          configured: data.configured !== false
        };
      }

      // If Edge function returns an error or is not found (404), fall through to Express proxy
      console.warn('Supabase Edge Function send-sms returned error or not deployed, trying backend proxy:', error);
    } catch (edgeErr: any) {
      console.warn('Supabase Edge function invocation failed, falling back to server proxy:', edgeErr?.message);
    }
  }

  // Fallback to Express backend proxy (/api/sms/send)
  try {
    const res = await fetch('/api/sms/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data) {
      return {
        success: Boolean(data.success),
        status: data.success ? 'Sent' : 'Failed',
        messageId: data.messageId,
        recipientCount: data.total || data.recipientCount || (payload.recipients?.length || 1),
        provider: data.provider || 'Server Gateway Proxy',
        providerResponse: data.providerResponse ? JSON.stringify(data.providerResponse) : undefined,
        error: data.error,
        configured: data.configured !== false,
        outboundIpUsed: data.outboundIpUsed
      };
    }

    return {
      success: false,
      status: 'Failed',
      recipientCount: payload.recipients?.length || 1,
      provider: 'Server Gateway Proxy',
      error: data?.error || `HTTP ${res.status}: Failed to dispatch SMS via backend proxy`,
      configured: false
    };
  } catch (netErr: any) {
    return {
      success: false,
      status: 'Failed',
      recipientCount: payload.recipients?.length || 1,
      provider: 'Backend Proxy',
      error: `Network error connecting to SMS backend: ${netErr?.message || 'Server unreachable'}`
    };
  }
}

/**
 * Backwards-compatible alias for sending single SMS supporting both object and positional params
 */
export async function sendSingleSms(
  recipientOrParams: string | {
    recipient: string;
    message: string;
    senderId?: string;
    branchId?: string;
    proxyUrl?: string;
    apiKey?: string;
  },
  maybeMessage?: string,
  maybeOptions?: {
    senderId?: string;
    branchId?: string;
    proxyUrl?: string;
    apiKey?: string;
  }
): Promise<SendSmsResponse> {
  if (typeof recipientOrParams === 'string') {
    return dispatchSms({
      recipient: recipientOrParams,
      message: maybeMessage || '',
      senderId: maybeOptions?.senderId,
      branchId: maybeOptions?.branchId
    });
  }
  return dispatchSms({
    recipient: recipientOrParams.recipient,
    message: recipientOrParams.message,
    senderId: recipientOrParams.senderId,
    branchId: recipientOrParams.branchId
  });
}

/**
 * Backwards-compatible alias for sending bulk SMS supporting both object and positional params
 */
export async function sendBulkSms(
  recipientsOrParams: string[] | {
    recipients: string[];
    message: string;
    senderId?: string;
    branchId?: string;
    proxyUrl?: string;
    apiKey?: string;
  },
  maybeMessage?: string,
  maybeOptions?: {
    senderId?: string;
    branchId?: string;
    proxyUrl?: string;
    apiKey?: string;
  }
): Promise<SendSmsResponse> {
  if (Array.isArray(recipientsOrParams)) {
    return dispatchSms({
      recipients: recipientsOrParams,
      message: maybeMessage || '',
      senderId: maybeOptions?.senderId,
      branchId: maybeOptions?.branchId
    });
  }
  return dispatchSms({
    recipients: recipientsOrParams.recipients,
    message: recipientsOrParams.message,
    senderId: recipientsOrParams.senderId,
    branchId: recipientsOrParams.branchId
  });
}

/**
 * Tests SMS connection status via server
 */
export async function testSmsGatewayConnection(): Promise<SmsConnectionTestResult> {
  try {
    const res = await fetch('/api/sms/test-connection', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    return {
      connected: Boolean(data.connected),
      status: data.status || (data.connected ? 'Connected' : 'Not Connected'),
      provider: data.provider || 'SMS Gateway',
      reason: data.reason || (data.connected ? 'Gateway connection active' : 'Gateway authentication failed'),
      outboundIpUsed: data.outboundIpUsed
    };
  } catch (err: any) {
    return {
      connected: false,
      status: 'Not Connected',
      provider: 'SMS Gateway (180.179.218.150)',
      reason: `Could not reach server endpoint: ${err?.message}`
    };
  }
}

/**
 * Fetches server outbound IP audit and gateway configuration status
 */
export async function getSmsIpStatus(): Promise<ServerIpStatusReport> {
  try {
    const res = await fetch('/api/sms/ip-status');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err: any) {
    return {
      productionEnvironment: 'Local/Preview',
      backendHostingProvider: 'Express Server',
      outboundPublicIpv4: 'Unavailable',
      isIpv4: false,
      isStatic: false,
      isDedicated: false,
      ipType: 'Dynamic',
      canSafelyWhitelist: false,
      whitelistStatus: 'Offline / Unavailable',
      readyForIpWhitelisting: false,
      whitelistingEligibility: 'Offline / Gateway not reached',
      smsGatewayConfigStatus: {
        provider: 'gateway180',
        configured: false,
        hasCredentials: false,
        connectionStatus: 'Not Configured'
      }
    };
  }
}

// Backwards-compatible helper aliases for SettingsPage
export function getSmsProxyConfig(): SmsProxyConfig {
  return {
    proxyUrl: '',
    apiKey: '',
    defaultSenderId: 'MILEMARKET'
  };
}

export function saveSmsProxyConfig(_config: SmsProxyConfig): void {
  // Configured on backend
}

export async function verifyStaticOutboundIp(_options?: { proxyUrl?: string; apiKey?: string }): Promise<OutboundIpStatus> {
  const status = await getSmsIpStatus();
  const isIpv4 = Boolean(status.isIpv4);
  return {
    staticOutboundIpv4: status.outboundPublicIpv4 || 'Unavailable',
    isIpv4,
    verifiedAt: new Date().toISOString(),
    sourceReflector: status.auditDetails?.sourceReflector || '180.179.218.150',
    success: isIpv4,
    endpoint: '/api/sms/ip-status',
    summary: status.readyForIpWhitelisting ? 'Verified Static IPv4 address from live server.' : undefined,
    error: isIpv4 ? undefined : 'Failed to verify static outbound IP'
  };
}

export async function fetchServerIpStatus(_proxyUrl?: string): Promise<ServerIpStatusReport> {
  return await getSmsIpStatus();
}

export async function testServerSmsConnection(_proxyUrl?: string): Promise<SmsConnectionTestResult> {
  return await testSmsGatewayConnection();
}
