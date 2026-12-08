import { SmsProvider, SendSmsParams, SendBulkSmsParams, SmsSendResult, SmsBalanceResult } from './types.js';
import { config } from '../config.js';
import { logger, maskPhone } from '../services/logger.js';
import { getOutboundIp } from '../services/ipVerifier.js';

/**
 * Beem Africa SMS Provider
 * Official Documentation: https://docs.beem.africa/sms-api
 * Required Auth: Basic Auth (api_key:secret_key)
 * Requires Static IPv4 Whitelisting in Beem Account Settings.
 */
export class BeemProvider implements SmsProvider {
  name = 'beem';

  private getAuthHeader(): string {
    const creds = `${config.beem.apiKey}:${config.beem.secretKey}`;
    return `Basic ${Buffer.from(creds).toString('base64')}`;
  }

  async sendSingle(params: SendSmsParams): Promise<SmsSendResult> {
    return this.sendBulk({
      recipients: [params.recipient],
      message: params.message,
      senderId: params.senderId
    });
  }

  async sendBulk(params: SendBulkSmsParams): Promise<SmsSendResult> {
    const { recipients, message, senderId } = params;
    const ipInfo = await getOutboundIp();

    if (!config.beem.apiKey || !config.beem.secretKey) {
      const errMsg = 'Beem Africa credentials (BEEM_API_KEY, BEEM_SECRET_KEY) are missing on the backend.';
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
      source_addr: senderId || config.beem.senderId,
      schedule_time: '',
      encoding: '0',
      message,
      recipients: recipients.map((dest, idx) => ({
        recipient_id: String(idx + 1),
        dest_addr: dest
      }))
    };

    logger.info(`Dispatching SMS via Beem Africa from Outbound IP: ${ipInfo.outboundIp} to ${recipients.length} recipients. First: ${maskPhone(recipients[0])}`);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      const response = await fetch(config.beem.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': this.getAuthHeader(),
          'User-Agent': 'MileMarket-SmsProxy/1.0'
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeout);

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        let errDesc = `Beem HTTP ${response.status}: ${JSON.stringify(data)}`;
        if (response.status === 403) {
          errDesc = `IP Whitelist Error (403): Your server's static outbound IP (${ipInfo.outboundIp}) is not yet whitelisted in Beem Africa portal. Please add ${ipInfo.outboundIp} to your Beem IP whitelist.`;
        }
        logger.error(`Beem API Error: ${errDesc}`);
        return {
          success: false,
          recipientCount: 0,
          provider: this.name,
          error: errDesc,
          providerResponse: data,
          outboundIpUsed: ipInfo.outboundIp
        };
      }

      logger.info(`Beem API Success: Dispatched to ${recipients.length} recipients`, data);
      return {
        success: true,
        messageId: (data as any)?.data?.dest_addr || (data as any)?.request_id || 'beem_ok',
        recipientCount: recipients.length,
        provider: this.name,
        providerResponse: data,
        outboundIpUsed: ipInfo.outboundIp
      };
    } catch (err: any) {
      const errMsg = err?.name === 'AbortError' ? 'Beem API request timed out (12s).' : err?.message || 'Network error connecting to Beem API';
      logger.error(`Beem Connection Error: ${errMsg}`);
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: errMsg,
        outboundIpUsed: ipInfo.outboundIp
      };
    }
  }

  async getBalance(): Promise<SmsBalanceResult> {
    try {
      const response = await fetch('https://apisms.beem.africa/public/v1/vendors/balance', {
        headers: {
          'Authorization': this.getAuthHeader(),
          'Content-Type': 'application/json'
        }
      });
      const data: any = await response.json().catch(() => ({}));
      if (response.ok && data?.data) {
        return {
          success: true,
          provider: this.name,
          balance: data.data.credit_bal,
          currency: 'SMS Credits'
        };
      }
      return {
        success: false,
        provider: this.name,
        error: `Beem Balance Error: ${JSON.stringify(data)}`
      };
    } catch (err: any) {
      return {
        success: false,
        provider: this.name,
        error: err?.message || 'Error fetching Beem balance'
      };
    }
  }
}
