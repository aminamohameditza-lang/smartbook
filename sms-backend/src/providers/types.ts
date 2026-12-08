export interface SendSmsParams {
  recipient: string;
  message: string;
  senderId?: string;
}

export interface SendBulkSmsParams {
  recipients: string[];
  message: string;
  senderId?: string;
}

export interface SmsSendResult {
  success: boolean;
  messageId?: string;
  recipientCount: number;
  provider: string;
  providerResponse?: any;
  error?: string;
  outboundIpUsed?: string;
}

export interface SmsBalanceResult {
  success: boolean;
  provider: string;
  balance?: number | string;
  currency?: string;
  error?: string;
}

export interface SmsProvider {
  name: string;
  sendSingle(params: SendSmsParams): Promise<SmsSendResult>;
  sendBulk(params: SendBulkSmsParams): Promise<SmsSendResult>;
  getBalance?(): Promise<SmsBalanceResult>;
}
