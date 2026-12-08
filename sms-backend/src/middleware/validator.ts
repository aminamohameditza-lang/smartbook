import { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';

/**
 * Normalizes phone numbers to standard E.164 without leading plus (e.g. 255712345678)
 * Handles:
 *  - '0712345678' -> '255712345678'
 *  - '0682345678' -> '255682345678'
 *  - '+255712345678' -> '255712345678'
 *  - '255712345678' -> '255712345678'
 */
export function normalizePhoneNumber(raw: string): string | null {
  if (!raw) return null;
  // Remove all spaces, dashes, brackets
  let cleaned = raw.replace(/[\s\-\(\)\.]/g, '');

  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }

  // Tanzania local 07xx / 06xx (10 digits)
  if (/^0[67]\d{8}$/.test(cleaned)) {
    return `255${cleaned.substring(1)}`;
  }

  // Tanzania already has 255 prefix (12 digits)
  if (/^255[67]\d{8}$/.test(cleaned)) {
    return cleaned;
  }

  // General international numbers (between 10 and 15 digits)
  if (/^\d{10,15}$/.test(cleaned)) {
    return cleaned;
  }

  return null;
}

export function sanitizeSenderId(senderId?: string): string {
  if (!senderId || typeof senderId !== 'string') {
    return config.defaultSenderId;
  }
  // Alphanumeric max 11 chars (telecom standard GSM 03.38)
  const cleaned = senderId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 11);
  return cleaned || config.defaultSenderId;
}

export function validateSingleSmsRequest(req: Request, res: Response, next: NextFunction): void {
  const { recipient, message, senderId } = req.body || {};

  if (!recipient || typeof recipient !== 'string') {
    res.status(400).json({
      success: false,
      error: 'Validation Error: Missing or invalid "recipient" phone number.'
    });
    return;
  }

  const normalizedPhone = normalizePhoneNumber(recipient);
  if (!normalizedPhone) {
    res.status(400).json({
      success: false,
      error: `Validation Error: Invalid phone number format "${recipient}". Expected valid phone like "0712345678" or "+255712345678".`
    });
    return;
  }

  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({
      success: false,
      error: 'Validation Error: "message" text cannot be empty.'
    });
    return;
  }

  if (message.length > 1600) {
    res.status(400).json({
      success: false,
      error: `Validation Error: Message exceeds maximum length of 1600 characters (${message.length} chars provided).`
    });
    return;
  }

  // Attach sanitized data to request body
  req.body.recipient = normalizedPhone;
  req.body.message = message.trim();
  req.body.senderId = sanitizeSenderId(senderId);

  next();
}

export function validateBulkSmsRequest(req: Request, res: Response, next: NextFunction): void {
  const { recipients, message, senderId } = req.body || {};

  if (!Array.isArray(recipients) || recipients.length === 0) {
    res.status(400).json({
      success: false,
      error: 'Validation Error: "recipients" must be a non-empty array of phone numbers.'
    });
    return;
  }

  if (recipients.length > config.maxBatchRecipients) {
    res.status(400).json({
      success: false,
      error: `Validation Error: Recipients count (${recipients.length}) exceeds maximum batch limit of ${config.maxBatchRecipients}.`
    });
    return;
  }

  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({
      success: false,
      error: 'Validation Error: "message" text cannot be empty.'
    });
    return;
  }

  if (message.length > 1600) {
    res.status(400).json({
      success: false,
      error: `Validation Error: Message exceeds maximum length of 1600 characters (${message.length} chars provided).`
    });
    return;
  }

  // Validate and deduplicate normalized numbers
  const validRecipients: string[] = [];
  const invalidNumbers: string[] = [];
  const seen = new Set<string>();

  for (const item of recipients) {
    const raw = typeof item === 'string' ? item : item?.phone || '';
    const norm = normalizePhoneNumber(raw);
    if (norm) {
      if (!seen.has(norm)) {
        seen.add(norm);
        validRecipients.push(norm);
      }
    } else if (raw) {
      invalidNumbers.push(raw);
    }
  }

  if (validRecipients.length === 0) {
    res.status(400).json({
      success: false,
      error: 'Validation Error: No valid phone numbers found in recipients list.',
      invalidNumbers
    });
    return;
  }

  req.body.recipients = validRecipients;
  req.body.invalidNumbers = invalidNumbers;
  req.body.message = message.trim();
  req.body.senderId = sanitizeSenderId(senderId);

  next();
}
