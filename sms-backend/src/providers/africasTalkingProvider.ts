import { SmsProvider, SendSmsParams, SendBulkSmsParams, SmsSendResult, SmsBalanceResult } from './types.js';
import { config } from '../config.js';
import { logger, maskPhone } from '../services/logger.js';
import { getOutboundIp } from '../services/ipVerifier.js';

export class AfricasTalkingProvider implements SmsProvider {
  name = 'africastalking';

  async sendSingle(params: SendSmsParams): Promise<SmsSendResult> {
    return this.sendBulk({
      recipients: [params.recipient],
      message: params.message,
      senderId: params.senderId
    });
  }

  async sendBulk(params: SendBulkSmsParams): Promise<SmsSendResult> {
    const ipInfo = await getOutboundIp();

    if (!config.africasTalking.apiKey || !config.africasTalking.username) {
      return {
        success: false,
        recipientCount: 0,
        provider: this.name,
        error: 'Africa\'s Talking credentials missing on backend.',
        outboundIpUsed: ipInfo.outboundIp
      };
    }

    // Africa's Talking expects comma-separated numbers with + prefix
    const formattedRecipients = params.recipients
      .map(r => r.startsWith('+') ? r : `+${r}`)
      .join(',');

    const formData = new URLSearchParams();
    formData.append('username', config.africasTalking.username);
    formData.append('to', formattedRecipients);
    formData.append('message', params.message);
    if (params.senderId || config.africasTalking.senderId) {
      formData.append('from', params.senderId || config.africasTalking.senderId);
    }

    logger.info(`Dispatching SMS via Africa's Talking from Outbound IP ${ipInfo.outboundIp} to ${params.recipients.length} recipients`);

    try {
      const response = await fetch(config.africasTalking.apiUrl, {
        method: 'POST',
        headers: {
          'apiKey': config.africasTalking.apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Accept': 'application/json',
          'User-Agent': 'MileMarket-SmsProxy/1.0'
        },
        body: formData.toString()
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return {
          success: false,
          recipientCount: 0,
          provider: this.name,
          error: `Africa's Talking HTTP ${response.status}: ${JSON.stringify(data)}`,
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
        error: err?.message || 'Error connecting to Africa\'s Talking API',
        outboundIpUsed: ipInfo.outboundIp
      };
    }
  }

  async getBalance(): Promise<SmsBalanceResult> {
    try {
      const url = `https://api.africastalking.com/version1/user?username=${config.africasTalking.username}`;
      const res = await fetch(url, {
        headers: {
          'apiKey': config.africasTalking.apiKey,
          'Accept': 'application/json'
        }
      });
      const data: any = await res.json().catch(() => ({}));
      if (res.ok && data?.UserData?.balance) {
        return {
          success: true,
          provider: this.name,
          balance: data.UserData.balance
        };
      }
      return { success: false, provider: this.name, error: JSON.stringify(data) };
    } catch (err: any) {
      return { success: false, provider: this.name, error: err?.message };
    }
  }
}
