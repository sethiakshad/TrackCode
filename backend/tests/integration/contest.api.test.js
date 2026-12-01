const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: Contest Performance Endpoints (/api/v1/contest)', () => {
  const userId = 'test-user-id-1';
  let token;

  beforeEach(() => {
    token = generateAccessToken({ userId });
  });

  describe('GET /api/v1/contest/history', () => {
    test('should return list of past contests attended with ranks and rating shifts', async () => {
      const res = await request(app)
        .get('/api/v1/contest/history')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data[0]).toHaveProperty('rank');
      expect(res.body.data[0]).toHaveProperty('new_rating');
      expect(res.body.data[0]).toHaveProperty('contests');
    });

    test('should return 401 Unauthorized when missing token', async () => {
      const res = await request(app)
        .get('/api/v1/contest/history');

      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /api/v1/contest/statistics', () => {
    test('should aggregate peak rating, average rank, and total solved across contests', async () => {
      const res = await request(app)
        .get('/api/v1/contest/statistics')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      const stats = res.body.data;
      expect(stats.totalContests).toBe(2);
      expect(stats.peakRating).toBe(1850);
      expect(stats.totalSolved).toBe(7); // 3 + 4
      expect(stats.averageRank).toBe(635); // (450 + 820) / 2
    });
  });

  describe('GET /api/v1/contest/rating', () => {
    test('should return chronologically ordered rating progression', async () => {
      const res = await request(app)
        .get('/api/v1/contest/rating')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data[0]).toHaveProperty('contestName');
      expect(res.body.data[0]).toHaveProperty('ratingChange');
    });
  });

  describe('GET /api/v1/contest/predictions', () => {
    test('should return AI/model predicted ranks and ratings', async () => {
      const res = await request(app)
        .get('/api/v1/contest/predictions')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].predicted_rank).toBe(400);
      expect(res.body.data[0].predicted_rating).toBe(1870);
    });
  });
});
