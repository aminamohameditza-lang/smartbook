/**
 * Server-Side SMS Gateway Service
 * 
 * Securely handles SMS provider API communication exclusively on the backend.
 * API keys, secrets, usernames, and passwords NEVER leave the server.
 */

export interface SmsProviderConfigStatus {
  provider: 'gateway180' | 'beem' | 'nextsms' | 'mock';
  gatewayUrl?: string;
  configured: boolean;
  hasCredentials: boolean;
  defaultSenderId: string;
  connectionStatus: 'Connected' | 'Not Connected' | 'Not Configured';
  lastTestedAt?: string;
  testDetails?: string;
  httpStatus?: number;
}

export interface SmsDispatchResult {
  success: boolean;
  messageId?: string;
  recipient?: string;
  recipientCount?: number;
  provider: string;
  outboundIpUsed?: string;
  error?: string;
  providerResponse?: any;
}

function normalizeTzPhone(raw: string): string | null {
  if (!raw) return null;
  let cleaned = raw.replace(/[\s\-\(\)\.]/g, '');
  if (cleaned.startsWith('+')) cleaned = cleaned.substring(1);

  if (/^0[67]\d{8}$/.test(cleaned)) return `255${cleaned.substring(1)}`;
  if (/^255[67]\d{8}$/.test(cleaned)) return cleaned;
  if (/^\d{10,15}$/.test(cleaned)) return cleaned;
  return null;
}

export function getSmsConfigStatus(): SmsProviderConfigStatus {
  const envProvider = (process.env.SMS_PROVIDER || '').toLowerCase();
  const defaultSenderId = process.env.SMS_SENDER_ID || process.env.BEEM_SENDER_ID || process.env.NEXTSMS_SENDER_ID || process.env.DEFAULT_SENDER_ID || 'MILEMARKET';
  const gatewayUrl = process.env.SMS_GATEWAY_URL || 'http://180.179.218.150/sendurlcomma.aspx';

  if (envProvider === 'mock') {
    return {
      provider: 'mock',
      gatewayUrl,
      configured: true,
      hasCredentials: true,
      defaultSenderId,
      connectionStatus: 'Connected',
      testDetails: 'Mock Provider Active for Staging/Testing'
    };
  }

  if (envProvider === 'nextsms') {
    const hasCreds = Boolean(process.env.NEXTSMS_USERNAME && process.env.NEXTSMS_PASSWORD);
    return {
      provider: 'nextsms',
      gatewayUrl: 'https://messaging-service.co.tz',
      configured: hasCreds,
      hasCredentials: hasCreds,
      defaultSenderId,
      connectionStatus: hasCreds ? 'Connected' : 'Not Configured',
      testDetails: hasCreds ? 'Credentials present in environment' : 'NEXTSMS_USERNAME / NEXTSMS_PASSWORD missing'
    };
  }

  if (envProvider === 'beem') {
    const hasCreds = Boolean(process.env.BEEM_API_KEY && process.env.BEEM_SECRET_KEY);
    return {
      provider: 'beem',
      gatewayUrl: 'https://apisms.beem.africa',
      configured: hasCreds,
      hasCredentials: hasCreds,
      defaultSenderId,
      connectionStatus: hasCreds ? 'Connected' : 'Not Configured',
      testDetails: hasCreds ? 'Credentials present in environment' : 'BEEM_API_KEY / BEEM_SECRET_KEY missing'
    };
  }

  // Primary Gateway: http://180.179.218.150/sendurlcomma.aspx
  const hasGatewayCreds = Boolean(
    (process.env.SMS_PROVIDER_USER || process.env.SMS_USER) &&
    (process.env.SMS_PROVIDER_PWD || process.env.SMS_PASSWORD)
  );

  return {
    provider: 'gateway180',
    gatewayUrl,
    configured: hasGatewayCreds,
    hasCredentials: hasGatewayCreds,
    defaultSenderId,
    connectionStatus: hasGatewayCreds ? 'Connected' : 'Not Configured',
    testDetails: hasGatewayCreds
      ? 'Gateway credentials configured in environment'
      : 'SMS_PROVIDER_USER / SMS_PROVIDER_PWD not configured in environment'
  };
}

/**
 * Tests real connection with the configured SMS provider gateway
 */
export async function testSmsConnection(): Promise<{
  connected: boolean;
  status: 'Connected' | 'Not Connected';
  provider: string;
  reason: string;
  httpStatus?: number;
  outboundIpUsed?: string;
}> {
  const status = getSmsConfigStatus();

  if (status.provider === 'mock') {
    return {
      connected: true,
      status: 'Connected',
      provider: 'Mock Provider (Testing Mode)',
      reason: 'Mock SMS provider is ready. Messages are safely logged to server console.'
    };
  }

  if (!status.hasCredentials) {
    return {
      connected: false,
      status: 'Not Connected',
      provider: status.provider === 'beem' ? 'Beem Africa' : 'NextSMS',
      reason: `Provider credentials are not configured in server environment variables. Please set ${
        status.provider === 'beem' ? 'BEEM_API_KEY and BEEM_SECRET_KEY' : 'NEXTSMS_USERNAME and NEXTSMS_PASSWORD'
      } on the server.`
    };
  }

  if (status.provider === 'beem') {
    const apiKey = process.env.BEEM_API_KEY!;
    const secretKey = process.env.BEEM_SECRET_KEY!;
    const authHeader = 'Basic ' + Buffer.from(`${apiKey}:${secretKey}`).toString('base64');

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      const res = await fetch('https://apisms.beem.africa/public/v1/vendors/balance', {
        method: 'GET',
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json'
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        return {
          connected: true,
          status: 'Connected',
          provider: 'Beem Africa',
          reason: `Successfully authenticated with Beem Africa gateway. Credit balance: ${data?.data?.credit_bal ?? 'Active'}`,
          httpStatus: res.status
        };
      }

      if (res.status === 403) {
        return {
          connected: false,
          status: 'Not Connected',
          provider: 'Beem Africa',
          reason: `HTTP 403 Forbidden: Beem Africa rejected request. Outbound IP is not in Beem whitelist.`,
          httpStatus: 403
        };
      }

      return {
        connected: false,
        status: 'Not Connected',
        provider: 'Beem Africa',
        reason: `HTTP ${res.status}: ${data?.message || 'Failed to authenticate with Beem Africa.'}`,
        httpStatus: res.status
      };
    } catch (err: any) {
      return {
        connected: false,
        status: 'Not Connected',
        provider: 'Beem Africa',
        reason: `Gateway network error: ${err?.message || 'Could not reach apisms.beem.africa'}`
      };
    }
  }

  // NextSMS
  if (status.provider === 'nextsms') {
    const user = process.env.NEXTSMS_USERNAME!;
    const pass = process.env.NEXTSMS_PASSWORD!;
    const authHeader = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      const res = await fetch('https://messaging-service.co.tz/api/sms/v1/balance', {
        method: 'GET',
        headers: {
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (res.ok) {
        return {
          connected: true,
          status: 'Connected',
          provider: 'NextSMS',
          reason: 'Successfully authenticated with NextSMS gateway.',
          httpStatus: res.status
        };
      }

      if (res.status === 403) {
        return {
          connected: false,
          status: 'Not Connected',
          provider: 'NextSMS',
          reason: 'HTTP 403 Forbidden: NextSMS rejected request because the server IP is not in the IP Access List.',
          httpStatus: 403
        };
      }

      return {
        connected: false,
        status: 'Not Connected',
        provider: 'NextSMS',
        reason: `HTTP ${res.status}: NextSMS authentication rejected.`,
        httpStatus: res.status
      };
    } catch (err: any) {
      return {
        connected: false,
        status: 'Not Connected',
        provider: 'NextSMS',
        reason: `Gateway network error: ${err?.message || 'Could not reach NextSMS'}`
      };
    }
  }

  if (status.provider === 'gateway180') {
    const user = process.env.SMS_PROVIDER_USER || process.env.SMS_USER || '';
    const pwd = process.env.SMS_PROVIDER_PWD || process.env.SMS_PASSWORD || '';
    const gatewayUrl = status.gatewayUrl || 'http://180.179.218.150/sendurlcomma.aspx';

    if (!user || !pwd) {
      return {
        connected: false,
        status: 'Not Connected',
        provider: 'SMS Gateway (180.179.218.150)',
        reason: 'Credentials missing in environment variables. Set SMS_PROVIDER_USER and SMS_PROVIDER_PWD on server or Supabase Edge Function secrets.'
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const testUrl = new URL(gatewayUrl);
      testUrl.searchParams.set('user', user);
      testUrl.searchParams.set('pwd', pwd);
      testUrl.searchParams.set('senderid', status.defaultSenderId);
      testUrl.searchParams.set('mobileno', '255700000000');
      testUrl.searchParams.set('msgtext', 'TestConnectionPing');
      testUrl.searchParams.set('priority', 'High');
      testUrl.searchParams.set('CountryCode', '255');

      const res = await fetch(testUrl.toString(), {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeout);
      const text = await res.text();
      const isOk = res.ok && !text.toLowerCase().includes('invalid login');

      return {
        connected: isOk,
        status: isOk ? 'Connected' : 'Not Connected',
        provider: 'SMS Gateway (180.179.218.150)',
        reason: isOk ? `Gateway reached: ${text.trim()}` : `Gateway rejected authentication: ${text.trim() || `HTTP ${res.status}`}`,
        httpStatus: res.status
      };
    } catch (err: any) {
      return {
        connected: false,
        status: 'Not Connected',
        provider: 'SMS Gateway (180.179.218.150)',
        reason: `Gateway network error: ${err?.message || 'Could not reach 180.179.218.150'}`
      };
    }
  }

  return {
    connected: false,
    status: 'Not Connected',
    provider: 'Unknown',
    reason: 'Unsupported provider configured.'
  };
}

/**
 * Dispatches an SMS securely from the server
 */
export async function sendSmsViaServer(payload: {
  recipient: string;
  message: string;
  senderId?: string;
}): Promise<SmsDispatchResult> {
  const normPhone = normalizeTzPhone(payload.recipient);
  if (!normPhone) {
    return {
      success: false,
      provider: 'Validation',
      error: `Invalid destination phone number: "${payload.recipient}". Must be 10-14 digits (e.g. 0712345678 or 255712345678).`
    };
  }

  const status = getSmsConfigStatus();
  const senderId = payload.senderId || status.defaultSenderId;

  if (status.provider === 'mock') {
    console.log(`[MOCK SMS DISPATCH] To: ${normPhone} | Sender: ${senderId} | Text: "${payload.message}"`);
    return {
      success: true,
      messageId: `mock_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      recipient: normPhone,
      recipientCount: 1,
      provider: 'Mock Provider'
    };
  }

  if (!status.hasCredentials) {
    return {
      success: false,
      provider: status.provider,
      error: `SMS provider credentials (${status.provider}) are not configured in server environment variables.`
    };
  }

  if (status.provider === 'beem') {
    const auth = 'Basic ' + Buffer.from(`${process.env.BEEM_API_KEY}:${process.env.BEEM_SECRET_KEY}`).toString('base64');
    try {
      const res = await fetch('https://apisms.beem.africa/v1/send', {
        method: 'POST',
        headers: {
          'Authorization': auth,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          source_addr: senderId,
          schedule_time: '',
          encoding: '0',
          message: payload.message,
          recipients: [{ recipient_id: 1, dest_addr: normPhone }]
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.successful) {
        return {
          success: true,
          messageId: data?.request_id || `beem_${Date.now()}`,
          recipient: normPhone,
          recipientCount: 1,
          provider: 'Beem Africa',
          providerResponse: data
        };
      }

      return {
        success: false,
        provider: 'Beem Africa',
        error: data?.message || `HTTP ${res.status}: Beem Africa dispatch failed`,
        providerResponse: data
      };
    } catch (err: any) {
      return {
        success: false,
        provider: 'Beem Africa',
        error: `Network error sending SMS: ${err?.message}`
      };
    }
  }

  if (status.provider === 'nextsms') {
    const auth = 'Basic ' + Buffer.from(`${process.env.NEXTSMS_USERNAME}:${process.env.NEXTSMS_PASSWORD}`).toString('base64');
    try {
      const res = await fetch('https://messaging-service.co.tz/api/sms/v1/text/single', {
        method: 'POST',
        headers: {
          'Authorization': auth,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          from: senderId,
          to: normPhone,
          text: payload.message
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return {
          success: true,
          messageId: data?.messages?.[0]?.messageId || `nextsms_${Date.now()}`,
          recipient: normPhone,
          recipientCount: 1,
          provider: 'NextSMS',
          providerResponse: data
        };
      }

      return {
        success: false,
        provider: 'NextSMS',
        error: data?.messages?.[0]?.status?.description || `HTTP ${res.status}: NextSMS dispatch failed`,
        providerResponse: data
      };
    } catch (err: any) {
      return {
        success: false,
        provider: 'NextSMS',
        error: `Network error sending SMS: ${err?.message}`
      };
    }
  }

  if (status.provider === 'gateway180') {
    const user = process.env.SMS_PROVIDER_USER || process.env.SMS_USER || '';
    const pwd = process.env.SMS_PROVIDER_PWD || process.env.SMS_PASSWORD || '';
    const gatewayUrl = status.gatewayUrl || 'http://180.179.218.150/sendurlcomma.aspx';

    try {
      const url = new URL(gatewayUrl);
      url.searchParams.set('user', user);
      url.searchParams.set('pwd', pwd);
      url.searchParams.set('senderid', senderId);
      url.searchParams.set('mobileno', normPhone);
      url.searchParams.set('msgtext', payload.message);
      url.searchParams.set('priority', 'High');
      url.searchParams.set('CountryCode', '255');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url.toString(), {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeout);

      const responseText = await res.text();
      const isSuccess = res.ok && !responseText.toLowerCase().includes('invalid') && !responseText.toLowerCase().includes('error') && !responseText.toLowerCase().includes('fail');

      return {
        success: isSuccess,
        messageId: `gw_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        recipient: normPhone,
        recipientCount: 1,
        provider: 'SMS Gateway (180.179.218.150)',
        providerResponse: responseText.trim(),
        error: isSuccess ? undefined : `Gateway error: ${responseText.trim() || `HTTP ${res.status}`}`
      };
    } catch (err: any) {
      return {
        success: false,
        provider: 'SMS Gateway (180.179.218.150)',
        error: `Network error sending SMS: ${err?.message}`
      };
    }
  }

  return {
    success: false,
    provider: 'Unknown',
    error: 'Unsupported provider'
  };
}
