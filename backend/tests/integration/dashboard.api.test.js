const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: Dashboard Telemetry & Endpoints (/api/v1/dashboard)', () => {
  const userId = 'test-user-id-1';
  let token;

  beforeEach(() => {
    token = generateAccessToken({ userId });
  });

  describe('GET /api/v1/dashboard/summary', () => {
    test('should return 200 with aggregated coding summary stats', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/summary')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toBeDefined();
      expect(res.body.data.user_id).toBe(userId);
      expect(res.body.data.total_solved).toBe(870);
      expect(res.body.data.contest_rating).toBe(1850);
      expect(res.body.data.streak).toBe(14);
    });

    test('should return 401 Unauthorized without auth token', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/summary');

      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /api/v1/dashboard/streak', () => {
    test('should return current streak count', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/streak')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toHaveProperty('streak');
      expect(res.body.data.streak).toBe(14);
    });
  });

  describe('GET /api/v1/dashboard/activity', () => {
    test('should return daily activity progress list', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/activity')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0]).toHaveProperty('solved');
      expect(res.body.data[0]).toHaveProperty('commits');
    });
  });

  describe('GET /api/v1/dashboard/weak-topics', () => {
    test('should identify topics requiring practice based on mastery score', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/weak-topics')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      // Weak topics are sorted by lowest mastery score
      if (res.body.data.length > 0) {
        expect(res.body.data[0]).toHaveProperty('topic');
        expect(res.body.data[0]).toHaveProperty('mastery_score');
      }
    });
  });

  describe('GET /api/v1/dashboard/achievements', () => {
    test('should return unlocked achievements and milestone badges', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/achievements')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  describe('GET /api/v1/dashboard/goals', () => {
    test('should return user active goals and targets', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/goals')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data[0].title).toBe('Solve 3 Medium DP problems');
      expect(res.body.data[0].target).toBe(3);
      expect(res.body.data[0].current).toBe(2);
    });
  });
});
