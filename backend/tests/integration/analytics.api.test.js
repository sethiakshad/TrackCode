const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: Analytics Endpoints (/api/v1/analytics)', () => {
  const userId = 'test-user-id-1';
  let token;

  beforeEach(() => {
    token = generateAccessToken({ userId });
  });

  describe('GET /api/v1/analytics/summary', () => {
    test('should return canonical analytics summary with 200 OK', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/summary')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.totalSolved).toBe(870);
      expect(res.body.data.easy).toBe(150);
      expect(res.body.data.medium).toBe(300);
      expect(res.body.data.hard).toBe(100);
      expect(res.body.data.contestsEntered).toBe(40);
    });

    test('should return 401 Unauthorized without Bearer token', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/summary');

      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /api/v1/analytics/topic-mastery', () => {
    test('should return 8 radar chart dimensions normalized to [0, 100]', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/topic-mastery')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeLessThanOrEqual(8);
      expect(res.body.data[0]).toHaveProperty('subject');
      expect(res.body.data[0]).toHaveProperty('value');
    });
  });

  describe('GET /api/v1/analytics/difficulty', () => {
    test('should return Easy, Medium, Hard problem distribution', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/difficulty')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toEqual([
        { name: 'Easy', count: 150, fill: '#10b981' },
        { name: 'Medium', count: 300, fill: '#f59e0b' },
        { name: 'Hard', count: 100, fill: '#ef4444' },
      ]);
    });
  });

  describe('GET /api/v1/analytics/heatmap', () => {
    test('should return calendar activity points with UTC date formatting', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/heatmap')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(3);
      expect(res.body.data[0].date).toBe('2026-10-01');
      expect(res.body.data[0].count).toBe(5);
    });
  });

  describe('GET /api/v1/analytics/weekly and /monthly', () => {
    test('should return weekly aggregated problem solving counts', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/weekly')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('should return monthly aggregated statistics', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/monthly')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data[0].month_start).toBe('2026-10-01');
      expect(res.body.data[0].problems_solved).toBe(14);
    });
  });

  describe('GET /api/v1/analytics/progress', () => {
    test('should return cumulative progress over time', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/progress')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data[res.body.data.length - 1].solved).toBe(14);
    });
  });
});
