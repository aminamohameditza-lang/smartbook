import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { config } from '../config.js';
import { logger } from '../services/logger.js';

export function requireProxyAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers['authorization'];
  const apiKeyHeader = req.headers['x-api-key'];

  let clientToken = '';

  if (typeof apiKeyHeader === 'string' && apiKeyHeader.trim()) {
    clientToken = apiKeyHeader.trim();
  } else if (typeof authHeader === 'string') {
    if (authHeader.startsWith('Bearer ')) {
      clientToken = authHeader.slice(7).trim();
    } else {
      clientToken = authHeader.trim();
    }
  }

  if (!clientToken) {
    logger.warn(`Unauthorized request rejected: No token provided from IP ${req.ip}`);
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Missing SMS Proxy API Key. Provide "x-api-key" or "Authorization: Bearer <TOKEN>".'
    });
    return;
  }

  // Safe timing comparison
  const expectedToken = config.proxyApiKey;
  let isMatch = false;

  try {
    const a = Buffer.from(clientToken);
    const b = Buffer.from(expectedToken);
    if (a.length === b.length) {
      isMatch = crypto.timingSafeEqual(a, b);
    }
  } catch {
    isMatch = clientToken === expectedToken;
  }

  if (!isMatch) {
    logger.warn(`Unauthorized request rejected: Invalid token provided from IP ${req.ip}`);
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid SMS Proxy API Key.'
    });
    return;
  }

  next();
}
