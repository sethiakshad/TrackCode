const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: Error Handling, Resilience & Rate Limiting', () => {
  const userId = 'test-user-id-1';
  let token;

  beforeEach(() => {
    token = generateAccessToken({ userId });
    mockDb.setFailureMode(false);
  });

  afterEach(() => {
    mockDb.setFailureMode(false);
  });

  describe('Database Failure Simulation', () => {
    test('should return 500 Internal Server Error when database connection drops', async () => {
      // Simulate database crash / failure
      mockDb.setFailureMode(true);

      const res = await request(app)
        .get('/api/v1/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(500);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toMatch(/Database connection failed|Internal server error/i);
    });

    test('health check /health should report degraded status when database is down', async () => {
      mockDb.setFailureMode(true);

      const res = await request(app)
        .get('/health');

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('degraded');
    });

    test('health check /health should report healthy status when database is reachable', async () => {
      const res = await request(app)
        .get('/health');

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('healthy');
      expect(res.body.memory).toHaveProperty('rssMb');
      expect(res.body.memory).toHaveProperty('heapUsedMb');
    });
  });

  describe('Non-Existent Routes & Resources', () => {
    test('should return 404 for non-existent endpoint', async () => {
      const res = await request(app)
        .get('/api/v1/non-existent-resource-endpoint');

      expect(res.statusCode).toBe(404);
    });
  });

  describe('Rate Limiter Behavior', () => {
    test('should allow requests within rate limit', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'test@example.com', password: 'Password123' });

      expect(res.statusCode).toBe(200);
    });

    test('should block requests and return 429 when auth rate limit is exceeded', async () => {
      // Auth limiter has max 50 requests per window
      // Send 50 requests
      for (let i = 0; i < 50; i++) {
        await request(app)
          .post('/api/v1/auth/login')
          .send({ email: 'test@example.com', password: 'Password123' });
      }

      // The 51st request should be blocked with 429
      const blockedRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'test@example.com', password: 'Password123' });

      expect(blockedRes.statusCode).toBe(429);
      expect(blockedRes.body.status).toBe('error');
      expect(blockedRes.body.message).toMatch(/Too many requests|Too many authentication attempts/);
    });
  });
});
