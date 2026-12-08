import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { logger } from './services/logger.js';
import { getOutboundIp } from './services/ipVerifier.js';
import { requireProxyAuth } from './middleware/auth.js';
import { rateLimiter } from './middleware/rateLimiter.js';
import { validateSingleSmsRequest, validateBulkSmsRequest } from './middleware/validator.js';
import { getSmsProvider } from './providers/index.js';

const app = express();

// Security Headers
app.use(helmet());

// Cross-Origin Resource Sharing
app.use(cors({
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // Allow server-to-server or curl requests with no origin
    if (!origin) return callback(null, true);

    if (config.allowedOrigins.includes('*') || config.allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // Also allow preview domains if wildcard is configured
    logger.warn(`CORS blocked request from origin: ${origin}`);
    callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key']
}));

// Body parsing with size limit
app.use(express.json({ limit: '1mb' }));

// -----------------------------------------------------------------------------
// PUBLIC DIAGNOSTICS & HEALTH CHECK
// -----------------------------------------------------------------------------

app.get('/health', async (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'milemarket-sms-proxy',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    provider: config.provider,
    environment: config.nodeEnv
  });
});

/**
 * Static Outbound IPv4 Address Verification Endpoint
 * Checks and returns the real public IPv4 address that this server uses
 * when making outbound HTTP requests to Bulk SMS Gateways.
 */
app.get('/api/ip', async (_req: Request, res: Response) => {
  try {
    const ipInfo = await getOutboundIp(true);
    res.json({
      success: true,
      staticOutboundIpv4: ipInfo.outboundIp,
      isIpv4: ipInfo.isIpv4,
      verifiedAt: ipInfo.verifiedAt,
      sourceReflector: ipInfo.sourceReflector,
      providerWhitelistingGuidance: {
        provider: config.provider,
        whitelistingRequired: config.provider !== 'mock',
        actionRequired: `Whitelist this IP address (${ipInfo.outboundIp}) in your SMS Provider portal (e.g. Beem Africa portal > IP Whitelist).`
      }
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: 'Failed to verify outbound IP',
      details: err?.message
    });
  }
});

/**
 * Raw plain-text IP endpoint for simple curl usage (curl https://.../api/ip/raw)
 */
app.get('/api/ip/raw', async (_req: Request, res: Response) => {
  try {
    const ipInfo = await getOutboundIp(true);
    res.type('text/plain').send(ipInfo.outboundIp);
  } catch (err: any) {
    res.status(500).type('text/plain').send('0.0.0.0');
  }
});

/**
 * Dedicated Diagnostic Endpoint for Provider Whitelisting
 * Returns exact public IPv4 address, validation status, and provider submission instructions.
 * Available at both /api/diagnostic/ip and /diagnostic/ip (with root aliases /diagnostic and /api/diagnostic).
 */
const handleDiagnosticIp = async (req: Request, res: Response) => {
  try {
    const ipInfo = await getOutboundIp(true);
    res.json({
      status: 'success',
      endpoint: req.originalUrl,
      publicIpv4: ipInfo.outboundIp,
      staticOutboundIpv4: ipInfo.outboundIp,
      format: 'IPv4',
      isValidIpv4: ipInfo.isIpv4,
      verified: ipInfo.isIpv4,
      verifiedAt: ipInfo.verifiedAt,
      sourceReflector: ipInfo.sourceReflector,
      summary: `The server outbound IPv4 address is ${ipInfo.outboundIp}. Submit this exact address to your Bulk SMS gateway provider (e.g. Beem Africa, NextSMS) for IP whitelisting.`,
      whitelistPayload: {
        label: 'MileMarket-SMS-Proxy-Backend',
        ipAddressToWhitelist: ipInfo.outboundIp,
        providerInstructions: {
          beemAfrica: {
            providerName: 'Beem Africa',
            portalUrl: 'https://beem.africa',
            menu: 'Account Settings > Security & API Access > IP Whitelist',
            ipToSubmit: ipInfo.outboundIp,
            apiEndpoint: 'https://apisms.beem.africa/v1/send'
          },
          nextSms: {
            providerName: 'NextSMS',
            portalUrl: 'https://messaging-service.co.tz',
            menu: 'Settings > Security & API Credentials > IP Access List',
            ipToSubmit: ipInfo.outboundIp,
            apiEndpoint: 'https://messaging-service.co.tz/api/sms/v1/text/single'
          }
        }
      }
    });
  } catch (err: any) {
    res.status(500).json({
      status: 'error',
      error: 'Failed to execute IP diagnostic verification',
      details: err?.message
    });
  }
};

app.get('/api/diagnostic/ip', handleDiagnosticIp);
app.get('/api/diagnostic', handleDiagnosticIp);
app.get('/diagnostic/ip', handleDiagnosticIp);
app.get('/diagnostic', handleDiagnosticIp);
app.get('/diagnostic/raw', async (_req: Request, res: Response) => {
  try {
    const ipInfo = await getOutboundIp(true);
    res.type('text/plain').send(ipInfo.outboundIp);
  } catch {
    res.status(500).type('text/plain').send('0.0.0.0');
  }
});

/**
 * GET /api/sms/outbound-ip
 * Returns actual public IPv4 observed by the SMS backend
 */
app.get('/api/sms/outbound-ip', async (_req: Request, res: Response) => {
  try {
    const ipInfo = await getOutboundIp(true);
    const isExplicitlyStatic = process.env.IS_STATIC_IP === 'true' || process.env.STATIC_EGRESS_VERIFIED === 'true';

    res.json({
      outboundIpv4: ipInfo.outboundIp,
      isIpv4: ipInfo.isIpv4,
      observedAt: ipInfo.verifiedAt,
      source: ipInfo.sourceReflector,
      hostingProvider: process.env.HOSTING_PROVIDER || 'Dedicated VPS / Cloud Server',
      productionEnvironment: process.env.NODE_ENV || 'production',
      ipType: isExplicitlyStatic ? 'Static / Dedicated' : 'Dynamic / Shared Cloud Pool',
      isStatic: isExplicitlyStatic,
      isDedicated: isExplicitlyStatic,
      canSafelyWhitelist: isExplicitlyStatic,
      whitelistStatus: isExplicitlyStatic ? 'Verified (Ready for IP Whitelisting)' : 'Not Verified (Dynamic/Shared IP)',
      whitelistingRecommendation: isExplicitlyStatic
        ? `VERIFIED STATIC: Outbound IP ${ipInfo.outboundIp} is confirmed static. Whitelist this in your SMS provider portal.`
        : `ATTENTION: Outbound IP ${ipInfo.outboundIp} is detected. If running on a VPS with a Reserved IP (DigitalOcean/AWS EIP), set IS_STATIC_IP=true in .env to confirm static reservation.`
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to verify outbound IP', details: err?.message });
  }
});

/**
 * GET /api/sms/ip-status
 * Complete environment, infrastructure, and SMS gateway status
 */
app.get('/api/sms/ip-status', async (_req: Request, res: Response) => {
  try {
    const ipInfo = await getOutboundIp(false);
    const provider = getSmsProvider();
    const isExplicitlyStatic = process.env.IS_STATIC_IP === 'true' || process.env.STATIC_EGRESS_VERIFIED === 'true';

    res.json({
      productionEnvironment: process.env.NODE_ENV === 'production' ? 'Dedicated Production VPS' : 'Development Server',
      backendHostingProvider: process.env.HOSTING_PROVIDER || 'Dedicated Cloud Server (Node.js Proxy)',
      outboundPublicIpv4: ipInfo.outboundIp,
      isIpv4: ipInfo.isIpv4,
      isStatic: isExplicitlyStatic,
      isDedicated: isExplicitlyStatic,
      ipType: isExplicitlyStatic ? 'Static / Dedicated' : 'Dynamic / Shared Cloud Pool',
      canSafelyWhitelist: isExplicitlyStatic,
      whitelistStatus: isExplicitlyStatic ? 'Verified (Ready for IP Whitelisting)' : 'Not Verified (Dynamic/Shared IP)',
      readyForIpWhitelisting: isExplicitlyStatic,
      smsGatewayConfigStatus: {
        provider: provider.name,
        configured: config.provider !== 'mock',
        hasCredentials: config.provider === 'mock' || Boolean(process.env.BEEM_API_KEY || process.env.NEXTSMS_USERNAME),
        connectionStatus: config.provider === 'mock' ? 'Connected' : 'Configured'
      },
      auditDetails: {
        observedAt: ipInfo.verifiedAt,
        sourceReflector: ipInfo.sourceReflector
      },
      recommendedArchitecture: {
        solution: 'Dedicated VPS Proxy with Reserved Static IPv4',
        details: 'Run this service on a DigitalOcean Droplet with Reserved IPv4 or AWS EC2 with Elastic IP.'
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to get IP status', details: err?.message });
  }
});

// -----------------------------------------------------------------------------
// PROTECTED SMS PROXY ENDPOINTS (Requires Auth & Rate Limiting)
// -----------------------------------------------------------------------------

const smsRouter = express.Router();
smsRouter.use(rateLimiter);
smsRouter.use(requireProxyAuth);

/**
 * Verify Connection & Ready State
 */
smsRouter.get('/status', async (_req: Request, res: Response) => {
  const ipInfo = await getOutboundIp();
  const provider = getSmsProvider();

  let balanceInfo: any = null;
  if (provider.getBalance) {
    balanceInfo = await provider.getBalance().catch(() => null);
  }

  res.json({
    success: true,
    message: 'SMS Proxy Backend is operational and authenticated.',
    outboundIp: ipInfo.outboundIp,
    isIpv4: ipInfo.isIpv4,
    provider: provider.name,
    defaultSenderId: config.defaultSenderId,
    balance: balanceInfo?.balance ?? 'N/A'
  });
});

/**
 * Send Single SMS
 */
smsRouter.post('/send', validateSingleSmsRequest, async (req: Request, res: Response) => {
  const { recipient, message, senderId } = req.body;
  const provider = getSmsProvider();

  try {
    const result = await provider.sendSingle({
      recipient,
      message,
      senderId
    });

    if (!result.success) {
      res.status(502).json({
        success: false,
        error: result.error || 'Failed to dispatch SMS via gateway.',
        provider: result.provider,
        outboundIpUsed: result.outboundIpUsed,
        providerResponse: result.providerResponse
      });
      return;
    }

    res.json({
      success: true,
      message: 'SMS sent successfully.',
      messageId: result.messageId,
      recipient,
      provider: result.provider,
      outboundIpUsed: result.outboundIpUsed
    });
  } catch (err: any) {
    logger.error('Unhandled error in /api/sms/send', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error while processing SMS dispatch.',
      details: err?.message
    });
  }
});

/**
 * Send Bulk SMS
 */
smsRouter.post('/bulk', validateBulkSmsRequest, async (req: Request, res: Response) => {
  const { recipients, message, senderId, invalidNumbers } = req.body;
  const provider = getSmsProvider();

  try {
    const result = await provider.sendBulk({
      recipients,
      message,
      senderId
    });

    if (!result.success) {
      res.status(502).json({
        success: false,
        error: result.error || 'Failed to dispatch bulk SMS via gateway.',
        provider: result.provider,
        outboundIpUsed: result.outboundIpUsed,
        providerResponse: result.providerResponse
      });
      return;
    }

    res.json({
      success: true,
      message: `Bulk SMS batch dispatched to ${result.recipientCount} recipients.`,
      recipientCount: result.recipientCount,
      invalidNumbersCount: invalidNumbers?.length || 0,
      invalidNumbers: invalidNumbers || [],
      provider: result.provider,
      outboundIpUsed: result.outboundIpUsed,
      providerResponse: result.providerResponse
    });
  } catch (err: any) {
    logger.error('Unhandled error in /api/sms/bulk', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error while processing Bulk SMS.',
      details: err?.message
    });
  }
});

/**
 * Check Provider SMS Credit Balance
 */
smsRouter.get('/balance', async (_req: Request, res: Response) => {
  const provider = getSmsProvider();
  if (!provider.getBalance) {
    res.json({
      success: true,
      provider: provider.name,
      balance: 'Unlimited / Not reported by provider'
    });
    return;
  }

  const result = await provider.getBalance();
  res.json(result);
});

app.use('/api/sms', smsRouter);

// -----------------------------------------------------------------------------
// GLOBAL ERROR HANDLER
// -----------------------------------------------------------------------------

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  logger.error('Global express error caught', err);
  res.status(500).json({
    success: false,
    error: err?.message || 'Internal Server Error'
  });
});

// -----------------------------------------------------------------------------
// START SERVER & LOG OUTBOUND IP
// -----------------------------------------------------------------------------

const PORT = config.port;

app.listen(PORT, '0.0.0.0', async () => {
  logger.info(`=======================================================`);
  logger.info(`MileMarket SMS Backend Proxy started on port ${PORT}`);
  logger.info(`Environment: ${config.nodeEnv} | Provider: ${config.provider}`);
  logger.info(`Querying and verifying server outbound IPv4 address...`);

  try {
    const ipInfo = await getOutboundIp(true);
    logger.info(`Verified Server Outbound IPv4: ${ipInfo.outboundIp}`);
    logger.info(`>> WHITELIST THIS IP IN YOUR SMS PROVIDER PORTAL: ${ipInfo.outboundIp} <<`);
  } catch (err) {
    logger.warn(`Could not immediately verify outbound IP:`, err);
  }
  logger.info(`=======================================================`);
});

export default app;
