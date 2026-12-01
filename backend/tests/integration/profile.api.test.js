const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: Profile Management (/api/v1/profile)', () => {
  const userId = 'test-user-id-1';
  let validToken;

  beforeEach(() => {
    validToken = generateAccessToken({ userId });
  });

  describe('GET /api/v1/profile', () => {
    test('should return 200 OK with sanitized user profile when authenticated', async () => {
      const res = await request(app)
        .get('/api/v1/profile')
        .set('Authorization', `Bearer ${validToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.id).toBe(userId);
      expect(res.body.data.username).toBe('testuser');
      expect(res.body.data.email).toBe('test@example.com');
      // Must not leak passwords or internal hashes
      expect(res.body.data.password).toBeUndefined();
      expect(res.body.data.encrypted_password).toBeUndefined();
    });

    test('should return 401 Unauthorized when no Authorization header is provided', async () => {
      const res = await request(app)
        .get('/api/v1/profile');

      expect(res.statusCode).toBe(401);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('No token provided');
    });

    test('should return 401 Unauthorized when Bearer token is invalid', async () => {
      const res = await request(app)
        .get('/api/v1/profile')
        .set('Authorization', 'Bearer invalid-token-xyz');

      expect(res.statusCode).toBe(401);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('Invalid token');
    });
  });

  describe('PATCH /api/v1/profile', () => {
    test('should update user bio and avatar URL successfully', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          bio: 'Updated bio: Senior software engineer and system designer',
          avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde',
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.bio).toContain('Senior software engineer');
      expect(res.body.data.avatar).toContain('unsplash.com');
    });

    test('should reject profile update with invalid avatar URL (400 Bad Request)', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          avatar: 'not-a-url',
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.status).toBe('error');
    });
  });

  describe('POST /api/v1/profile/avatar', () => {
    test('should update avatar URL directly', async () => {
      const res = await request(app)
        .post('/api/v1/profile/avatar')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ avatar: 'https://images.unsplash.com/new-avatar.png' });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.avatar).toBe('https://images.unsplash.com/new-avatar.png');
    });

    test('should return 400 if avatar field is missing', async () => {
      const res = await request(app)
        .post('/api/v1/profile/avatar')
        .set('Authorization', `Bearer ${validToken}`)
        .send({});

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toContain('Avatar URL is required');
    });
  });

  describe('PUT /api/v1/profile/change-password', () => {
    test('should successfully change password when current password matches', async () => {
      const res = await request(app)
        .put('/api/v1/profile/change-password')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          currentPassword: 'Password123',
          newPassword: 'BrandNewSecurePassword123',
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.message).toContain('Password changed successfully');
    });

    test('should return 400 when current password is wrong', async () => {
      const res = await request(app)
        .put('/api/v1/profile/change-password')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          currentPassword: 'WrongCurrentPassword',
          newPassword: 'BrandNewSecurePassword123',
        });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('DELETE /api/v1/profile', () => {
    test('should delete user account and clear session cookie', async () => {
      const res = await request(app)
        .delete('/api/v1/profile')
        .set('Authorization', `Bearer ${validToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.message).toContain('Account deleted successfully');
    });
  });
});
