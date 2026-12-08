import dotenv from 'dotenv';
dotenv.config();

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  proxyApiKey: string;
  allowedOrigins: string[];
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  maxBatchRecipients: number;
  provider: 'beem' | 'nextsms' | 'africastalking' | 'generic' | 'mock';
  defaultSenderId: string;
  beem: {
    apiKey: string;
    secretKey: string;
    senderId: string;
    apiUrl: string;
  };
  nextsms: {
    username: string;
    password: string;
    senderId: string;
    apiUrl: string;
    bulkApiUrl: string;
  };
  africasTalking: {
    apiKey: string;
    username: string;
    senderId: string;
    apiUrl: string;
  };
  generic: {
    apiUrl: string;
    authHeader: string;
  };
}

const rawOrigins = process.env.ALLOWED_ORIGINS || '*';
const allowedOrigins = rawOrigins.split(',').map(o => o.trim()).filter(Boolean);

export const config: ServerConfig = {
  port: parseInt(process.env.PORT || '4000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  proxyApiKey: process.env.SMS_PROXY_API_KEY || 'dev_secret_proxy_key_replace_in_production',
  allowedOrigins: allowedOrigins.length > 0 ? allowedOrigins : ['*'],
  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
  rateLimitMaxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '60', 10),
  maxBatchRecipients: parseInt(process.env.MAX_BATCH_RECIPIENTS || '500', 10),
  provider: (process.env.SMS_PROVIDER as any) || 'mock',
  defaultSenderId: process.env.DEFAULT_SENDER_ID || 'MILEMARKET',
  beem: {
    apiKey: process.env.BEEM_API_KEY || '',
    secretKey: process.env.BEEM_SECRET_KEY || '',
    senderId: process.env.BEEM_SENDER_ID || process.env.DEFAULT_SENDER_ID || 'MILEMARKET',
    apiUrl: process.env.BEEM_API_URL || 'https://apisms.beem.africa/v1/send'
  },
  nextsms: {
    username: process.env.NEXTSMS_USERNAME || '',
    password: process.env.NEXTSMS_PASSWORD || '',
    senderId: process.env.NEXTSMS_SENDER_ID || process.env.DEFAULT_SENDER_ID || 'MILEMARKET',
    apiUrl: process.env.NEXTSMS_API_URL || 'https://messaging-service.co.tz/api/sms/v1/text/single',
    bulkApiUrl: process.env.NEXTSMS_BULK_API_URL || 'https://messaging-service.co.tz/api/sms/v1/text/multi'
  },
  africasTalking: {
    apiKey: process.env.AT_API_KEY || '',
    username: process.env.AT_USERNAME || '',
    senderId: process.env.AT_SENDER_ID || process.env.DEFAULT_SENDER_ID || 'MILEMARKET',
    apiUrl: process.env.AT_API_URL || 'https://api.africastalking.com/version1/messaging'
  },
  generic: {
    apiUrl: process.env.GENERIC_SMS_URL || '',
    authHeader: process.env.GENERIC_SMS_AUTH_HEADER || ''
  }
};
