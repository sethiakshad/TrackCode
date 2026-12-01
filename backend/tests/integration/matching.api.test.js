const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: 1v1 Vector Matchmaking & Dynamic Elo (/api/v1/matching)', () => {
  const userId = 'test-user-id-1';
  const opponentId = 'test-user-id-2';
  let token;

  beforeEach(() => {
    token = generateAccessToken({ userId });
  });

  describe('GET /api/v1/matching/profile', () => {
    test('should return authenticated player 10D skill vector and rating', async () => {
      const res = await request(app)
        .get('/api/v1/matching/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.userId).toBe(userId);
      expect(res.body.data.contestRating).toBe(1850);
      expect(Array.isArray(res.body.data.vectorDimensions)).toBe(true);
      expect(res.body.data.vectorDimensions.length).toBe(10);
      expect(Array.isArray(res.body.data.vector)).toBe(true);
      expect(res.body.data.vector.length).toBe(10);
    });

    test('should return 401 Unauthorized without token', async () => {
      const res = await request(app)
        .get('/api/v1/matching/profile');

      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /api/v1/matching/find-match', () => {
    test('should find closest opponents using optimized vector similarity search', async () => {
      const res = await request(app)
        .post('/api/v1/matching/find-match?algorithm=optimized&topK=3')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toHaveProperty('matches');
      expect(res.body.data).toHaveProperty('candidatesEvaluated');
      expect(res.body.data).toHaveProperty('executionTimeMs');
      expect(res.body.data.algorithm).toBe('optimized_bucketed_unit_dot_product');
      expect(Array.isArray(res.body.data.matches)).toBe(true);
    });

    test('should support naive brute-force vector search comparison', async () => {
      const res = await request(app)
        .post('/api/v1/matching/find-match?algorithm=naive&topK=3')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.algorithm).toBe('naive_linear_scan');
    });
  });

  describe('POST /api/v1/matching/record-outcome', () => {
    test('should update ratings with dynamic Elo deltas on win', async () => {
      const res = await request(app)
        .post('/api/v1/matching/record-outcome')
        .set('Authorization', `Bearer ${token}`)
        .send({
          opponentUserId: opponentId,
          outcome: 'win',
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.outcome).toBe('win');
      expect(res.body.data.playerA.ratingDelta).toBeGreaterThan(0);
      expect(res.body.data.playerB.ratingDelta).toBeLessThan(0);
      expect(res.body.data.playerA.newRating).toBe(res.body.data.playerA.oldRating + res.body.data.playerA.ratingDelta);
    });

    test('should update ratings with negative delta for player A on loss', async () => {
      const res = await request(app)
        .post('/api/v1/matching/record-outcome')
        .set('Authorization', `Bearer ${token}`)
        .send({
          opponentUserId: opponentId,
          outcome: 'loss',
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.playerA.ratingDelta).toBeLessThan(0);
      expect(res.body.data.playerB.ratingDelta).toBeGreaterThan(0);
    });

    test('should reject invalid outcome with 400 Bad Request', async () => {
      const res = await request(app)
        .post('/api/v1/matching/record-outcome')
        .set('Authorization', `Bearer ${token}`)
        .send({
          opponentUserId: opponentId,
          outcome: 'surrender', // invalid
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toContain('opponentUserId and outcome');
    });
  });
});
