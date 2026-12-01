const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { RateLimiter } = require('../backend/src/middleware/rateLimiter');
const { metricsCollector } = require('../backend/src/middleware/performanceMiddleware');

describe('Middleware & Instrumentation Tests', () => {
  it('RateLimiter should allow requests within window limit and block subsequent requests', () => {
    const limiter = new RateLimiter(5000, 3); // 3 requests per 5s
    const middleware = limiter.middleware({ max: 3 });

    let allowed = 0;
    let blocked = 0;

    const mockReq = { ip: '192.168.1.1', path: '/test-rate' };
    const mockRes = {
      setHeader: () => {},
      status: (code) => {
        if (code === 429) blocked++;
        return { json: () => {} };
      },
    };
    const next = () => { allowed++; };

    // Request 1, 2, 3 should succeed
    middleware(mockReq, mockRes, next);
    middleware(mockReq, mockRes, next);
    middleware(mockReq, mockRes, next);

    // Request 4 should be rejected with 429
    middleware(mockReq, mockRes, next);

    assert.equal(allowed, 3, 'First 3 requests must be allowed');
    assert.equal(blocked, 1, '4th request must be blocked');
  });

  it('MetricsCollector should calculate accurate P50, P95, and P99 percentiles', () => {
    metricsCollector.reset();

    // Record synthetic latencies: 1ms to 100ms
    for (let i = 1; i <= 100; i++) {
      metricsCollector.recordRequest('GET', '/api/v1/test', 200, i, 512);
    }

    const summary = metricsCollector.getMetricsSummary();
    assert.equal(summary.totalRequests, 100);
    assert.equal(summary.successfulRequests, 100);
    assert.equal(summary.errorRequests, 0);

    // Median (P50) of 1..100 should be 50ms
    assert.equal(summary.latency.p50Ms, 50);
    // P95 of 1..100 should be 95ms
    assert.equal(summary.latency.p95Ms, 95);
    // P99 of 1..100 should be 99ms
    assert.equal(summary.latency.p99Ms, 99);
  });
});

