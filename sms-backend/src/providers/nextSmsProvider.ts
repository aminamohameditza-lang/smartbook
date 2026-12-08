import { SmsProvider, SendSmsParams, SendBulkSmsParams, SmsSendResult, SmsBalanceResult } from './types.js';
import { config } from '../config.js';
import { logger, maskPhone } from '../services/logger.js';
import { getOutboundIp } from '../services/ipVerifier.js';

/**
 * NextSMS Tanzania Provider
 * Official Documentation: https://documenter.getpostman.com/view/10065405/SzYT6XbY
 * Required Auth: Basic Auth (username:password)
 * Requires Static IP whitelisting in NextSMS portal.
 */
export class NextSmsProvider implements SmsProvider {
  name = 'nextsms';

  private getAuthHeader(): string {
    const creds = `${config.nextsms.username}:${config.nextsms.password}`;
    return `Basic ${Buffer.from(creds).toString('base64')}`;
  }

  async sendSingle(params: SendSmsParams): Promise<SmsSendResult> {
    const ipInfo = await getOutboundIp();

    if (!config.nextsms.username || !config.nextsms.password) {
      const errMsg = 'NextSMS credentials (NEXTSMS_USERNAME, NEXTSMS_PASSWORD) missing on the backend.';
      logger.error(errMsg);
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: errMsg,
        outboundIpUsed: ipInfo.outboundIp
      };
    }

    const payload = {
      from: params.senderId || config.nextsms.senderId,
      to: params.recipient,
      text: params.message
    };

    logger.info(`Dispatching SMS via NextSMS from Outbound IP ${ipInfo.outboundIp} to ${maskPhone(params.recipient)}`);

    try {
      const response = await fetch(config.nextsms.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': this.getAuthHeader(),
          'User-Agent': 'MileMarket-SmsProxy/1.0'
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        let errDesc = `NextSMS HTTP ${response.status}: ${JSON.stringify(data)}`;
        if (response.status === 403) {
          errDesc = `IP Whitelist Error (403): Your server's static outbound IP (${ipInfo.outboundIp}) is not whitelisted in NextSMS portal.`;
        }
        logger.error(`NextSMS Error: ${errDesc}`);
        return {
          success: false,
          recipientCount: 0,
          provider: this.name,
          error: errDesc,
          providerResponse: data,
          outboundIpUsed: ipInfo.outboundIp
        };
      }

      return {
        success: true,
        messageId: (data as any)?.messages?.[0]?.messageId || 'nextsms_ok',
        recipientCount: 1,
        provider: this.name,
        providerResponse: data,
        outboundIpUsed: ipInfo.outboundIp
      };
    } catch (err: any) {
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: err?.message || 'Error connecting to NextSMS API',
        outboundIpUsed: ipInfo.outboundIp
      };
    }
  }

  async sendBulk(params: SendBulkSmsParams): Promise<SmsSendResult> {
    const ipInfo = await getOutboundIp();

    if (!config.nextsms.username || !config.nextsms.password) {
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: 'NextSMS credentials missing on backend.',
        outboundIpUsed: ipInfo.outboundIp
      };
    }

    const payload = {
      from: params.senderId || config.nextsms.senderId,
      to: params.recipients,
      text: params.message
    };

    logger.info(`Dispatching Bulk SMS via NextSMS to ${params.recipients.length} recipients`);

    try {
      const response = await fetch(config.nextsms.bulkApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': this.getAuthHeader(),
          'User-Agent': 'MileMarket-SmsProxy/1.0'
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return {
          success: false,
          recipientCount: 0,
          provider: this.name,
          error: `NextSMS Bulk HTTP ${response.status}: ${JSON.stringify(data)}`,
          providerResponse: data,
          outboundIpUsed: ipInfo.outboundIp
        };
      }

      return {
        success: true,
        recipientCount: params.recipients.length,
        provider: this.name,
        providerResponse: data,
        outboundIpUsed: ipInfo.outboundIp
      };
    } catch (err: any) {
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: err?.message || 'Error connecting to NextSMS Bulk API',
        outboundIpUsed: ipInfo.outboundIp
      };
    }
  }

  async getBalance(): Promise<SmsBalanceResult> {
    try {
      const response = await fetch('https://messaging-service.co.tz/api/sms/v1/balance', {
        headers: { 'Authorization': this.getAuthHeader() }
      });
      const data: any = await response.json().catch(() => ({}));
      if (response.ok) {
        return {
          success: true,
          provider: this.name,
          balance: data?.sms_balance || data?.balance || 'Active'
        };
      }
      return { success: false, provider: this.name, error: JSON.stringify(data) };
    } catch (err: any) {
      return { success: false, provider: this.name, error: err?.message };
    }
  }
}
