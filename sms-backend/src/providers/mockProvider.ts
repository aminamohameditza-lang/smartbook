import { SmsProvider, SendSmsParams, SendBulkSmsParams, SmsSendResult, SmsBalanceResult } from './types.js';
import { logger, maskPhone } from '../services/logger.js';
import { getOutboundIp } from '../services/ipVerifier.js';

export class MockProvider implements SmsProvider {
  name = 'mock';

  async sendSingle(params: SendSmsParams): Promise<SmsSendResult> {
    return this.sendBulk({
      recipients: [params.recipient],
      message: params.message,
      senderId: params.senderId
    });
  }

  async sendBulk(params: SendBulkSmsParams): Promise<SmsSendResult> {
    const ipInfo = await getOutboundIp();
    logger.info(`[MOCK SMS SIMULATOR] Outbound IP: ${ipInfo.outboundIp} | Dispatched to ${params.recipients.length} recipients (First: ${maskPhone(params.recipients[0])})`);

    return {
      success: true,
      messageId: `mock_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      recipientCount: params.recipients.length,
      provider: 'mock (sandbox simulator)',
      providerResponse: {
        status: 'delivered',
        recipientsDelivered: params.recipients.length,
        note: 'Mock SMS mode active. Set SMS_PROVIDER=beem or nextsms to send real telecom SMS.'
      },
      outboundIpUsed: ipInfo.outboundIp
    };
  }

  async getBalance(): Promise<SmsBalanceResult> {
    return {
      success: true,
      provider: 'mock',
      balance: 99999,
      currency: 'Mock Test Credits'
    };
  }
}
