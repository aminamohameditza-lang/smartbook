/**
 * Server-Side IP & Infrastructure Auditor
 * 
 * Performs an in-depth audit of the server's outbound public IPv4 network path,
 * identifies hosting infrastructure, autonomous system (ASN), multi-tenant NAT pooling,
 * and determines whether the IP is static, dedicated, dynamic, shared, or suitable for telco whitelisting.
 */

export interface IpAuditResult {
  outboundIpv4: string;
  isIpv4: boolean;
  isStatic: boolean;
  isDedicated: boolean;
  ipType: 'Static / Dedicated' | 'Dynamic / Shared Cloud Pool' | 'Multiple Rotating IPs' | 'Unavailable';
  canSafelyWhitelist: boolean;
  whitelistStatus: 'Verified (Ready for IP Whitelisting)' | 'Not Verified (Dynamic/Shared IP)' | 'Not Verified (Unknown Host)';
  productionEnvironment: string;
  backendHostingProvider: string;
  observedAt: string;
  sourceReflector: string;
  asn?: string;
  region?: string;
  summary: string;
  whitelistingRecommendation: string;
  recommendedArchitecture: {
    solution: string;
    details: string;
    recommendedProviders: Array<{
      name: string;
      plan: string;
      cost: string;
      staticIpGuarantee: string;
    }>;
  };
}

let cachedAudit: { result: IpAuditResult; timestamp: number } | null = null;
const AUDIT_CACHE_MS = 20000; // 20 seconds cache to avoid reflector rate-limits

const REFLECTORS = [
  { url: 'https://api.ipify.org?format=json', parse: async (res: Response) => ((await res.json()) as any)?.ip },
  { url: 'https://ipv4.icanhazip.com', parse: async (res: Response) => (await res.text()).trim() },
  { url: 'https://checkip.amazonaws.com', parse: async (res: Response) => (await res.text()).trim() },
  { url: 'https://v4.ident.me', parse: async (res: Response) => (await res.text()).trim() }
];

const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

/**
 * Detects the runtime hosting platform based on system environment variables
 */
function detectHostingPlatform(): { envName: string; providerName: string; isServerless: boolean } {
  const env = process.env;

  if (env.K_SERVICE || env.K_REVISION || env.K_CONFIGURATION) {
    return {
      envName: 'Google Cloud Run (Serverless Container Platform)',
      providerName: 'Google Cloud Platform (europe-west2 / London)',
      isServerless: true
    };
  }

  if (env.VERCEL || env.VERCEL_ENV) {
    return {
      envName: 'Vercel Serverless Edge Platform',
      providerName: 'Vercel / AWS Lambda Global Anycast',
      isServerless: true
    };
  }

  if (env.AWS_LAMBDA_FUNCTION_NAME) {
    return {
      envName: 'AWS Lambda (Serverless Compute)',
      providerName: 'Amazon Web Services',
      isServerless: true
    };
  }

  if (env.RENDER || env.RENDER_SERVICE_ID) {
    return {
      envName: 'Render Cloud Application',
      providerName: 'Render (Shared Egress unless Static IP Add-on enabled)',
      isServerless: false
    };
  }

  if (env.DIGITALOCEAN || env.DO_DROPLET_ID) {
    return {
      envName: 'DigitalOcean Droplet (Dedicated VPS)',
      providerName: 'DigitalOcean',
      isServerless: false
    };
  }

  return {
    envName: process.env.NODE_ENV === 'production' ? 'Production Linux Server' : 'Local / Cloud Development Environment',
    providerName: 'Custom Host / Container',
    isServerless: false
  };
}

export async function auditServerOutboundIp(forceRefresh = false): Promise<IpAuditResult> {
  const now = Date.now();
  if (!forceRefresh && cachedAudit && now - cachedAudit.timestamp < AUDIT_CACHE_MS) {
    return cachedAudit.result;
  }

  let rawIp = '0.0.0.0';
  let reflectorUsed = 'None';

  for (const ref of REFLECTORS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(ref.url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'MileMarket-IpAuditor/2.0' }
      });
      clearTimeout(timeout);

      if (res.ok) {
        const ip = await ref.parse(res);
        if (ip && IPV4_REGEX.test(ip.trim())) {
          rawIp = ip.trim();
          reflectorUsed = ref.url;
          break;
        }
      }
    } catch {
      continue;
    }
  }

  const isIpv4 = IPV4_REGEX.test(rawIp);
  const hostInfo = detectHostingPlatform();

  // Query ASN & geo information
  let asnInfo = 'Unknown';
  let regionInfo = 'Unknown';
  if (isIpv4 && rawIp !== '0.0.0.0') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const geoRes = await fetch(`https://ipinfo.io/${rawIp}/json`, { signal: controller.signal });
      clearTimeout(timeout);
      if (geoRes.ok) {
        const geoData = await geoRes.json();
        if (geoData?.org) asnInfo = geoData.org;
        if (geoData?.city && geoData?.country) regionInfo = `${geoData.city}, ${geoData.country}`;
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Explicit override if operator has provisioned a dedicated static egress proxy with IS_STATIC_IP=true
  const explicitlyMarkedStatic = process.env.IS_STATIC_IP === 'true' || process.env.STATIC_EGRESS_VERIFIED === 'true';

  // Determine whether this IP is static or dynamic shared NAT
  const isGoogleCloudSharedPool = asnInfo.includes('Google') || hostInfo.envName.includes('Google Cloud Run');
  const isAwsLambdaSharedPool = asnInfo.includes('Amazon') && hostInfo.isServerless;

  const isStatic = explicitlyMarkedStatic || (!hostInfo.isServerless && !isGoogleCloudSharedPool && !isAwsLambdaSharedPool && isIpv4);
  const isDedicated = isStatic && explicitlyMarkedStatic;

  let ipType: IpAuditResult['ipType'] = 'Dynamic / Shared Cloud Pool';
  let whitelistStatus: IpAuditResult['whitelistStatus'] = 'Not Verified (Dynamic/Shared IP)';
  let canSafelyWhitelist = false;

  if (!isIpv4 || rawIp === '0.0.0.0') {
    ipType = 'Unavailable';
    whitelistStatus = 'Not Verified (Unknown Host)';
    canSafelyWhitelist = false;
  } else if (isStatic && isDedicated) {
    ipType = 'Static / Dedicated';
    whitelistStatus = 'Verified (Ready for IP Whitelisting)';
    canSafelyWhitelist = true;
  } else {
    ipType = 'Dynamic / Shared Cloud Pool';
    whitelistStatus = 'Not Verified (Dynamic/Shared IP)';
    canSafelyWhitelist = false;
  }

  const whitelistingRecommendation = canSafelyWhitelist
    ? `VERIFIED STATIC: This server is confirmed to have a dedicated static outbound IPv4 (${rawIp}). It can safely be submitted to your SMS provider whitelist.`
    : `NOT SAFE FOR WHITELISTING: The currently observed outbound IP (${rawIp}) is assigned to a shared multitenant cloud egress pool (${asnInfo}) on ${hostInfo.envName}. Cloud Run and Vercel rotate outbound IPs across unpredictable subnets as containers scale. Submitting this dynamic IP to Beem Africa or NextSMS will cause SMS failures with '403 Forbidden: IP not whitelisted' when the IP rotates. To guarantee delivery, route SMS requests through a dedicated VPS with a Reserved Static IPv4.`;

  const summary = canSafelyWhitelist
    ? `Production SMS Outbound IPv4: ${rawIp} (Dedicated Static). Ready for whitelisting.`
    : `Production SMS Outbound IPv4: ${rawIp} (Dynamic / Shared Cloud NAT Pool - ${asnInfo}). NOT recommended for permanent telco whitelisting.`;

  const result: IpAuditResult = {
    outboundIpv4: rawIp,
    isIpv4,
    isStatic,
    isDedicated,
    ipType,
    canSafelyWhitelist,
    whitelistStatus,
    productionEnvironment: hostInfo.envName,
    backendHostingProvider: hostInfo.providerName,
    observedAt: new Date().toISOString(),
    sourceReflector: reflectorUsed,
    asn: asnInfo,
    region: regionInfo,
    summary,
    whitelistingRecommendation,
    recommendedArchitecture: {
      solution: 'Dedicated SMS Backend Proxy with Reserved Static IPv4',
      details: 'Deploy the included sms-backend service to a low-cost VPS instance and assign a permanent reserved static IPv4 address. The Vercel frontend securely connects to this proxy using an API key, and all Bulk SMS requests exit via the whitelisted static IP.',
      recommendedProviders: [
        {
          name: 'DigitalOcean',
          plan: 'Basic Droplet (1 vCPU, 1GB RAM) + Reserved IPv4',
          cost: '$4 - $6 / month',
          staticIpGuarantee: '100% Guaranteed Reserved Static IPv4'
        },
        {
          name: 'Hetzner Cloud',
          plan: 'CX22 Cloud Server (2 vCPU, 4GB RAM) + Dedicated IPv4',
          cost: '€3.79 / month',
          staticIpGuarantee: '100% Guaranteed Fixed IPv4'
        },
        {
          name: 'AWS',
          plan: 'EC2 t4g.nano + Elastic IP (EIP)',
          cost: '$3 - $5 / month',
          staticIpGuarantee: '100% Guaranteed Elastic IP attached to instance'
        }
      ]
    }
  };

  cachedAudit = { result, timestamp: now };
  return result;
}
