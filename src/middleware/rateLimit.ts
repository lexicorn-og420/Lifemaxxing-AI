import type { NextFunction, Request, Response } from 'express';
import type { AuthRequest } from './auth.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

interface RateLimitOptions {
  name: string;
  maxRequests: number;
  windowMs: number;
  message?: string;
  keyByUser?: boolean;
}

const stores = new Map<string, Map<string, Bucket>>();

function getStore(name: string): Map<string, Bucket> {
  let store = stores.get(name);
  if (!store) {
    store = new Map<string, Bucket>();
    stores.set(name, store);
  }
  return store;
}

// Periodic cleanup of expired rate-limit buckets to avoid unbounded memory growth
setInterval(() => {
  const now = Date.now();
  for (const store of stores.values()) {
    for (const [key, bucket] of store.entries()) {
      if (bucket.resetAt <= now) {
        store.delete(key);
      }
    }
  }
}, 5 * 60 * 1000).unref();

export function createRateLimiter(options: RateLimitOptions) {
  const store = getStore(options.name);

  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthRequest;
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket.remoteAddress ||
      'unknown';

    const identifier =
      options.keyByUser && authReq.user?.uid ? `user:${authReq.user.uid}` : `ip:${ip}`;
    const key = `${options.name}:${identifier}`;
    const now = Date.now();

    let bucket = store.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      store.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.maxRequests) {
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          options.message ||
          `Rate limit exceeded. Please wait ${retryAfterSec}s before trying again.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    next();
  };
}

export const apiGeneralLimiter = createRateLimiter({
  name: 'api_general',
  maxRequests: 120,
  windowMs: 60 * 1000,
  message: 'Too many requests. Please slow down and try again shortly.',
});

export const aiEndpointLimiter = createRateLimiter({
  name: 'ai_intel',
  maxRequests: 15,
  windowMs: 60 * 1000,
  keyByUser: true,
  message: 'AI analysis rate limit reached (15 requests/minute). Please wait a moment and try again.',
});

export const uploadEndpointLimiter = createRateLimiter({
  name: 'uploads',
  maxRequests: 20,
  windowMs: 5 * 60 * 1000,
  keyByUser: true,
  message: 'Upload limit reached (20 uploads per 5 minutes). Please wait before uploading more files.',
});

export const complianceEndpointLimiter = createRateLimiter({
  name: 'compliance',
  maxRequests: 8,
  windowMs: 15 * 60 * 1000,
  message: 'Too many compliance submissions. Please wait 15 minutes or email adityanarayanjhabp@gmail.com.',
});
