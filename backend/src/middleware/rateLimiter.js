/**
 * Lightweight sliding window in-memory rate limiter.
 * Protects auth and sync endpoints against abuse without external Redis dependency.
 */

class RateLimiter {
  constructor(windowMs = 60000, maxRequests = 100) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.hits = new Map();

    // Clean up expired keys every minute
    setInterval(() => this.cleanup(), 60000).unref();
  }

  cleanup() {
    const now = Date.now();
    for (const [key, timestamps] of this.hits.entries()) {
      const valid = timestamps.filter(t => now - t < this.windowMs);
      if (valid.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, valid);
      }
    }
  }

  middleware(options = {}) {
    const windowMs = options.windowMs || this.windowMs;
    const max = options.max || this.maxRequests;
    const message = options.message || 'Too many requests, please try again later.';

    return (req, res, next) => {
      const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
      const key = `${ip}:${req.baseUrl || req.path}`;
      const now = Date.now();

      const timestamps = this.hits.get(key) || [];
      const validTimestamps = timestamps.filter(t => now - t < windowMs);

      if (validTimestamps.length >= max) {
        const oldest = validTimestamps[0];
        const retryAfterSec = Math.ceil((oldest + windowMs - now) / 1000);
        res.setHeader('Retry-After', retryAfterSec);
        res.setHeader('X-RateLimit-Limit', max);
        res.setHeader('X-RateLimit-Remaining', 0);
        res.setHeader('X-RateLimit-Reset', Math.ceil((oldest + windowMs) / 1000));
        return res.status(429).json({
          status: 'error',
          statusCode: 429,
          message,
          retryAfterSeconds: retryAfterSec,
        });
      }

      validTimestamps.push(now);
      this.hits.set(key, validTimestamps);

      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', max - validTimestamps.length);
      res.setHeader('X-RateLimit-Reset', Math.ceil((validTimestamps[0] + windowMs) / 1000));

      next();
    };
  }

  reset() {
    this.hits.clear();
  }
}

const defaultLimiter = new RateLimiter(60000, 120); // 120 req / min general
const syncLimiter = new RateLimiter(60000, 20);     // 20 req / min for external sync
const authLimiter = new RateLimiter(60000, 30);     // 30 req / min for login/register

module.exports = {
  RateLimiter,
  defaultLimiter,
  syncLimiter,
  authLimiter,
};

