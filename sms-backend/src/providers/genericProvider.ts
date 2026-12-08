import { SmsProvider, SendSmsParams, SendBulkSmsParams, SmsSendResult } from './types.js';
import { config } from '../config.js';
import { logger } from '../services/logger.js';
import { getOutboundIp } from '../services/ipVerifier.js';

export class GenericProvider implements SmsProvider {
  name = 'generic';

  async sendSingle(params: SendSmsParams): Promise<SmsSendResult> {
    return this.sendBulk({
      recipients: [params.recipient],
      message: params.message,
      senderId: params.senderId
    });
  }

  async sendBulk(params: SendBulkSmsParams): Promise<SmsSendResult> {
    const ipInfo = await getOutboundIp();

    if (!config.generic.apiUrl) {
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: 'Generic SMS gateway URL (GENERIC_SMS_URL) not configured.',
        outboundIpUsed: ipInfo.outboundIp
      };
    }

    const payload = {
      sender: params.senderId || config.defaultSenderId,
      recipients: params.recipients,
      message: params.message
    };

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'MileMarket-SmsProxy/1.0'
      };
      if (config.generic.authHeader) {
        headers['Authorization'] = config.generic.authHeader;
      }

      const response = await fetch(config.generic.apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      return {
        success: response.ok,
        recipientCount: response.ok ? params.recipients.length : 0,
        provider: this.name,
        providerResponse: data,
        error: response.ok ? undefined : `HTTP ${response.status}: ${JSON.stringify(data)}`,
        outboundIpUsed: ipInfo.outboundIp
      };
    } catch (err: any) {
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: err?.message || 'Error connecting to generic SMS gateway',
        outboundIpUsed: ipInfo.outboundIp
      };
    }
  }
}
