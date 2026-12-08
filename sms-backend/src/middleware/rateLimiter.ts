import { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';
import { logger } from '../services/logger.js';

interface ClientRecord {
  count: number;
  resetAt: number;
}

const clientMap = new Map<string, ClientRecord>();

// Cleanup stale clients periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of clientMap.entries()) {
    if (now > record.resetAt) {
      clientMap.delete(key);
    }
  }
}, 60000);

export function rateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  let record = clientMap.get(key);
  if (!record || now > record.resetAt) {
    record = {
      count: 1,
      resetAt: now + config.rateLimitWindowMs
    };
    clientMap.set(key, record);
  } else {
    record.count++;
  }

  res.setHeader('X-RateLimit-Limit', config.rateLimitMaxRequests);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, config.rateLimitMaxRequests - record.count));
  res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

  if (record.count > config.rateLimitMaxRequests) {
    const retryAfter = Math.ceil((record.resetAt - now) / 1000);
    logger.warn(`Rate limit exceeded for client ${key}. Requests: ${record.count}/${config.rateLimitMaxRequests}`);
    res.setHeader('Retry-After', retryAfter);
    res.status(429).json({
      success: false,
      error: `Too Many Requests: Rate limit exceeded. Try again in ${retryAfter} seconds.`,
      retryAfterSeconds: retryAfter
    });
    return;
  }

  next();
}
