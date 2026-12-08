// Supabase Edge Function: send-sms
// Handles secure SMS dispatch via http://180.179.218.150/sendurlcomma.aspx
// Deploy with: supabase functions deploy send-sms

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function normalizeTanzaniaPhone(raw: string): string | null {
  if (!raw) return null;
  let cleaned = String(raw).replace(/[\s\-\(\)\.]/g, "");
  if (cleaned.startsWith("+")) cleaned = cleaned.substring(1);

  // Local Tanzania mobile: 07XXXXXXXX or 06XXXXXXXX -> 2557XXXXXXXX
  if (/^0[67]\d{8}$/.test(cleaned)) {
    return `255${cleaned.substring(1)}`;
  }
  // Already starting with 255
  if (/^255[67]\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  // Generic 10-15 digit phone
  if (/^\d{10,15}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error: "Method not allowed. Use POST." }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { recipient, recipients, message, senderId } = body;

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "Message text is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Collect recipient list
    const rawList: string[] = [];
    if (Array.isArray(recipients) && recipients.length > 0) {
      rawList.push(...recipients);
    } else if (recipient) {
      rawList.push(recipient);
    }

    if (rawList.length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "At least one recipient phone number is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Normalize phone numbers
    const validPhones: string[] = [];
    const invalidPhones: string[] = [];

    for (const r of rawList) {
      const normalized = normalizeTanzaniaPhone(r);
      if (normalized) {
        validPhones.push(normalized);
      } else {
        invalidPhones.push(r);
      }
    }

    if (validPhones.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `No valid destination phone numbers found. Invalid: ${invalidPhones.join(", ")}`,
          invalidRecipients: invalidPhones
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Deduplicate phone numbers
    const uniquePhones = Array.from(new Set(validPhones));

    // Gateway Configuration
    const gatewayUrl = Deno.env.get("SMS_GATEWAY_URL") || "http://180.179.218.150/sendurlcomma.aspx";
    const user = Deno.env.get("SMS_PROVIDER_USER") || Deno.env.get("SMS_USER") || "";
    const pwd = Deno.env.get("SMS_PROVIDER_PWD") || Deno.env.get("SMS_PASSWORD") || "";
    const defaultSender = Deno.env.get("SMS_DEFAULT_SENDER_ID") || "MILEMARKET";
    const finalSenderId = senderId || defaultSender;

    // Check if credentials are configured
    if (!user || !pwd) {
      return new Response(
        JSON.stringify({
          success: false,
          configured: false,
          status: "Failed",
          provider: "SMS Gateway (180.179.218.150)",
          error: "SMS Provider credentials are not configured in Supabase Edge Function secrets. Required: SMS_PROVIDER_USER and SMS_PROVIDER_PWD.",
          setupInstructions: "Set secrets via: supabase secrets set SMS_PROVIDER_USER=your_user SMS_PROVIDER_PWD=your_password",
          recipientCount: uniquePhones.length,
          gatewayUrl
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Construct request to gateway
    const mobilenoStr = uniquePhones.join(",");
    const url = new URL(gatewayUrl);
    url.searchParams.set("user", user);
    url.searchParams.set("pwd", pwd);
    url.searchParams.set("senderid", finalSenderId);
    url.searchParams.set("mobileno", mobilenoStr);
    url.searchParams.set("msgtext", message);
    url.searchParams.set("priority", "High");
    url.searchParams.set("CountryCode", "255");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    const gatewayResponse = await fetch(url.toString(), {
      method: "GET",
      signal: controller.signal
    });
    clearTimeout(timeout);

    const responseText = await gatewayResponse.text();
    const isSuccess = gatewayResponse.ok && !responseText.toLowerCase().includes("invalid") && !responseText.toLowerCase().includes("error") && !responseText.toLowerCase().includes("fail");

    const messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(7)}`;

    return new Response(
      JSON.stringify({
        success: isSuccess,
        status: isSuccess ? "Sent" : "Failed",
        configured: true,
        messageId,
        recipientCount: uniquePhones.length,
        recipients: uniquePhones,
        provider: "SMS Gateway (180.179.218.150)",
        providerResponse: responseText.trim(),
        error: isSuccess ? undefined : `Gateway Response: ${responseText.trim() || `HTTP ${gatewayResponse.status}`}`
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        status: "Failed",
        error: err?.message || "Failed to communicate with SMS Gateway",
        provider: "SMS Gateway (180.179.218.150)"
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
