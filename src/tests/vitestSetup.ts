// Prevent unmocked unit tests in jsdom from sending mutating API requests to the running localhost:3000 dev server.
const originalFetch = globalThis.fetch;

if (typeof originalFetch === 'function') {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : input.toString();
    if (url.startsWith('http://localhost:3000/api/') || url.startsWith('/api/')) {
      if (url.includes('/api/health') || url.includes('/api/ip')) {
        return new Response(JSON.stringify({ status: 'healthy', ok: true, ip: '127.0.0.1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Isolated unit test network guard (localhost:3000 blocked in unmocked tests)'
        }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        }
      );
    }
    return originalFetch(input as any, init);
  }) as typeof fetch;
}
