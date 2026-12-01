const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { analyticsCache, dashboardCache } = require('../../src/utils/cache');

describe('API Integration Tests: In-Memory Caching & Performance Telemetry', () => {
  const userId = 'test-user-id-1';
  let token;

  beforeEach(() => {
    token = generateAccessToken({ userId });
    analyticsCache.flush();
    analyticsCache.resetStats();
  });

  test('cold request should trigger cache miss and populate cache with response data', async () => {
    expect(analyticsCache.getStats().hits).toBe(0);
    expect(analyticsCache.getStats().misses).toBe(0);

    const res = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-response-time']).toBeDefined();

    // After cold request, key should exist in cache
    const cacheKey = `analytics:summary:${userId}`;
    const cachedData = analyticsCache.get(cacheKey);
    expect(cachedData).toBeDefined();
    expect(cachedData.totalSolved).toBe(870);
  });

  test('warm request should hit cache and increment hits counter', async () => {
    // 1. Initial request populates cache
    await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);

    const statsBefore = analyticsCache.getStats();
    const hitsBefore = statsBefore.hits;

    // 2. Second request should hit cache
    const res = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    const statsAfter = analyticsCache.getStats();
    expect(statsAfter.hits).toBe(hitsBefore + 1);
  });

  test('GET /api/v1/metrics should expose live telemetry and cache stats', async () => {
    // Fire a couple requests to generate metrics
    await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);
    await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);

    const res = await request(app)
      .get('/api/v1/metrics');

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('success');
    expect(res.body.data).toHaveProperty('latency');
    expect(res.body.data.latency).toHaveProperty('p50Ms');
    expect(res.body.data.latency).toHaveProperty('p95Ms');
    expect(res.body.data.latency).toHaveProperty('p99Ms');
    expect(res.body.data).toHaveProperty('requestsPerSecond');
    expect(res.body.data).toHaveProperty('cache');
    expect(res.body.data.cache.analytics).toHaveProperty('hitRate');
  });

  test('cache invalidation should force fresh database fetch', async () => {
    // Populate cache
    await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);

    // Invalidate prefix
    analyticsCache.delPrefix('analytics:summary');

    const cacheKey = `analytics:summary:${userId}`;
    expect(analyticsCache.get(cacheKey)).toBeNull();

    // Subsequent request will miss and re-populate
    const res = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(analyticsCache.get(cacheKey)).not.toBeNull();
  });
});
