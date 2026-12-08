/**
 * IP Verifier Service
 * Queries authoritative public IP reflectors from the server environment
 * to determine the exact outbound IPv4 address used for external HTTP requests.
 */

export interface IpVerificationResult {
  outboundIp: string;
  isIpv4: boolean;
  verifiedAt: string;
  sourceReflector: string;
  error?: string;
}

let cachedResult: IpVerificationResult | null = null;
let lastCheckTime = 0;
const CACHE_TTL_MS = 30000; // 30 seconds cache

const REFLECTORS = [
  { url: 'https://api.ipify.org?format=json', parse: async (res: Response) => ((await res.json()) as any)?.ip },
  { url: 'https://ipv4.icanhazip.com', parse: async (res: Response) => (await res.text()).trim() },
  { url: 'https://v4.ident.me', parse: async (res: Response) => (await res.text()).trim() },
  { url: 'https://checkip.amazonaws.com', parse: async (res: Response) => (await res.text()).trim() }
];

const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

export async function getOutboundIp(forceRefresh = false): Promise<IpVerificationResult> {
  const now = Date.now();
  if (!forceRefresh && cachedResult && now - lastCheckTime < CACHE_TTL_MS) {
    return cachedResult;
  }

  for (const reflector of REFLECTORS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(reflector.url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'MileMarket-SmsProxy-IpVerifier/1.0' }
      });
      clearTimeout(timeout);

      if (res.ok) {
        const rawIp = await reflector.parse(res);
        const cleanIp = (rawIp || '').trim();
        const isIpv4 = IPV4_REGEX.test(cleanIp);

        const result: IpVerificationResult = {
          outboundIp: cleanIp,
          isIpv4,
          verifiedAt: new Date().toISOString(),
          sourceReflector: reflector.url
        };

        cachedResult = result;
        lastCheckTime = now;
        return result;
      }
    } catch {
      // Try next reflector
      continue;
    }
  }

  return {
    outboundIp: '0.0.0.0',
    isIpv4: false,
    verifiedAt: new Date().toISOString(),
    sourceReflector: 'None (network unreachable)',
    error: 'Failed to query public IP reflectors. Ensure the server has outbound internet access.'
  };
}
