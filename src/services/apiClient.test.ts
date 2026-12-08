import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiClient, ApiError } from './apiClient';

describe('ApiClient & Unified Response Interceptor', () => {
  let client: ApiClient;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    client = new ApiClient('http://test.local');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('HTTP Status Code Handling', () => {
    it('handles 200 OK genuine success cleanly without triggering errors', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ success: true, message: 'All good', count: 42 })
      });

      const errorHandler = vi.fn();
      client.onError(errorHandler);

      const res = await client.get('/api/test-success');
      expect(res.status).toBe(200);
      expect(res.data).toEqual({ success: true, message: 'All good', count: 42 });
      expect(errorHandler).not.toHaveBeenCalled();
    });

    it('handles 401 Unauthorized as a genuine authentication failure', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Invalid email/username or password', errorCode: 'INVALID_CREDENTIALS' })
      });

      const errorHandler = vi.fn();
      client.onError(errorHandler);

      await expect(client.post('/api/auth/login', { identifier: 'user@test.com', password: 'bad' }))
        .rejects.toThrow('Invalid email/username or password');

      expect(errorHandler).toHaveBeenCalledTimes(1);
      const reportedError: ApiError = errorHandler.mock.calls[0][0];
      expect(reportedError.status).toBe(401);
      expect(reportedError.code).toBe('UNAUTHORIZED');
      expect(reportedError.isAuthError).toBe(true);
      expect(reportedError.isRaceCondition).toBe(false);
    });

    it('handles 403 Forbidden as inactive or forbidden account', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Staff account is inactive. Please contact your Super Administrator.' })
      });

      const errorHandler = vi.fn();
      client.onError(errorHandler);

      await expect(client.post('/api/auth/login', { identifier: 'inactive@test.com', password: '123' }))
        .rejects.toThrow('Staff account is inactive');

      expect(errorHandler).toHaveBeenCalledTimes(1);
      const reportedError: ApiError = errorHandler.mock.calls[0][0];
      expect(reportedError.status).toBe(403);
      expect(reportedError.code).toBe('FORBIDDEN');
      expect(reportedError.isForbidden).toBe(true);
      expect(reportedError.isRaceCondition).toBe(false);
    });

    it('handles 429 Rate Limited with appropriate code and error classification', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Too many requests. Please try again shortly.' })
      });

      await expect(client.get('/api/rate-limited'))
        .rejects.toMatchObject({
          status: 429,
          code: 'RATE_LIMITED',
          isRateLimit: true
        });
    });

    it('handles 500 Server Error as genuine server failure', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Database disk read error' })
      });

      const errorHandler = vi.fn();
      client.onError(errorHandler);

      await expect(client.get('/api/db/state'))
        .rejects.toMatchObject({
          status: 500,
          code: 'SERVER_ERROR',
          message: 'Database disk read error'
        });

      expect(errorHandler).toHaveBeenCalledTimes(1);
    });
  });

  describe('Race Condition & Abort Handling', () => {
    it('suppresses error notifications when a request is aborted or canceled', async () => {
      const abortError = new Error('The user aborted a request.');
      abortError.name = 'AbortError';

      globalThis.fetch = vi.fn().mockRejectedValue(abortError);

      const errorHandler = vi.fn();
      client.onError(errorHandler);

      try {
        await client.get('/api/aborted-req');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.isRaceCondition).toBe(true);
        expect(err.isCanceled).toBe(true);
        expect(err.status).toBe(0);
      }

      // Crucial test: global error handler MUST NOT be triggered for race conditions or aborted requests!
      expect(errorHandler).not.toHaveBeenCalled();
    });

    it('deduplicates concurrent identical in-flight requests to eliminate race conditions', async () => {
      let fetchCalls = 0;
      globalThis.fetch = vi.fn().mockImplementation(() => {
        fetchCalls++;
        return new Promise(resolve => {
          setTimeout(() => {
            resolve({
              ok: true,
              status: 200,
              statusText: 'OK',
              headers: new Headers({ 'content-type': 'application/json' }),
              json: async () => ({ success: true, db: { users: [] } })
            });
          }, 30);
        });
      });

      // Fire two identical requests concurrently (simulating rapid UI mount + state hydration)
      const [res1, res2] = await Promise.all([
        client.get('/api/db/state'),
        client.get('/api/db/state')
      ]);

      expect(fetchCalls).toBe(1);
      expect(res1.data).toEqual(res2.data);
    });

    it('marks older superseded requests with the same tag as race conditions and suppresses notifications', async () => {
      const errorHandler = vi.fn();
      client.onError(errorHandler);

      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(() => {
        callCount++;
        const currentCall = callCount;
        return new Promise(resolve => {
          // Simulate first call taking longer than second call
          const delay = currentCall === 1 ? 80 : 20;
          setTimeout(() => {
            resolve({
              ok: true,
              status: 200,
              statusText: 'OK',
              headers: new Headers({ 'content-type': 'application/json' }),
              json: async () => ({ callNumber: currentCall })
            });
          }, delay);
        });
      });

      // Dispatch req1 (slow) with tag 'search:query'
      const p1 = client.get('/api/search', { tag: 'search:query', deduplicate: false });
      // Dispatch req2 (fast) with the exact same tag 'search:query'
      const p2 = client.get('/api/search', { tag: 'search:query', deduplicate: false });

      const res2 = await p2;
      expect(res2.data).toEqual({ callNumber: 2 });

      // p1 was superseded by p2, so when p1 finishes it should be recognized as a superseded race condition
      await expect(p1).rejects.toMatchObject({
        isRaceCondition: true,
        code: 'RACE_CONDITION_SUPERSEDED'
      });

      // Global error handler must not have been notified of the superseded request!
      expect(errorHandler).not.toHaveBeenCalled();
    });
  });

  describe('Server Auth Verification', () => {
    it('authenticates staff successfully and returns sanitized user without error', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          success: true,
          user: {
            id: 'u-1',
            email: 'admin@milepos.co.tz',
            name: 'Baraka Mwalimu',
            role: 'Super Administrator'
          },
          token: 'tok_abc123'
        })
      });

      const res = await client.auth.login({
        identifier: 'admin@milepos.co.tz',
        password: 'admin123'
      });

      expect(res.data.success).toBe(true);
      expect(res.data.user.email).toBe('admin@milepos.co.tz');
      expect(res.data.token).toBe('tok_abc123');
    });
  });
});
