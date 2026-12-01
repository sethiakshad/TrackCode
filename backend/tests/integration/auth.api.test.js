const request = require('supertest');
const app = require('../../src/app');
const { generateRefreshToken } = require('../../src/services/authService');
const { mockDb } = require('../fixtures/mockDb');

describe('API Integration Tests: Authentication & Authorization Flow', () => {
  describe('POST /api/v1/auth/register', () => {
    test('should register a new user successfully with 201 Created and set refresh cookie', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'newdeveloper@trackcode.test',
          password: 'Password123!',
          name: 'NewDev',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toHaveProperty('accessToken');
      expect(res.body.data.user.email).toBe('newdeveloper@trackcode.test');
      expect(res.headers['set-cookie']).toBeDefined();
    });

    test('should reject registration if email or password is missing (400 Bad Request)', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'missingpass@example.com' });

      expect(res.statusCode).toBe(400);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toMatch(/Validation failed|Email and password/);
    });

    test('should reject registration if email is already taken (400 Bad Request)', async () => {
      // test@example.com is pre-seeded in mockDb.tables.users
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          password: 'Password123!',
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('already registered');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    test('should authenticate existing user and return accessToken with 200 OK', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'test@example.com',
          password: 'Password123',
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toHaveProperty('accessToken');
      expect(res.body.data.user.id).toBe('test-user-id-1');
      expect(res.headers['set-cookie']).toBeDefined();
    });

    test('should return 401 Unauthorized for unregistered email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'ghost@example.com',
          password: 'AnyPassword',
        });

      expect(res.statusCode).toBe(401);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('Invalid email or password');
    });

    test('should return 401 Unauthorized for incorrect password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'test@example.com',
          password: 'WrongPassword',
        });

      expect(res.statusCode).toBe(401);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('Invalid email or password');
    });
  });

  describe('POST /api/v1/auth/refresh-token', () => {
    test('should issue new access token and rotate refresh token with valid cookie', async () => {
      const validRefreshToken = generateRefreshToken({ userId: 'test-user-id-1' });

      const res = await request(app)
        .post('/api/v1/auth/refresh-token')
        .set('Cookie', [`refreshToken=${validRefreshToken}`]);

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data).toHaveProperty('accessToken');
      expect(res.headers['set-cookie']).toBeDefined();
    });

    test('should return 401 Unauthorized when no refresh token cookie is provided', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh-token');

      expect(res.statusCode).toBe(401);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('No refresh token provided');
    });

    test('should return 401 Unauthorized when refresh token is malformed', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh-token')
        .set('Cookie', ['refreshToken=malformed.invalid.token']);

      expect(res.statusCode).toBe(401);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toContain('Invalid or expired refresh token');
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    test('should clear refresh token cookie with 200 OK', async () => {
      const res = await request(app)
        .post('/api/v1/auth/logout');

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.message).toContain('Logged out successfully');
    });
  });

  describe('POST /api/v1/auth/forgot-password', () => {
    test('should return success message without leaking email existence', async () => {
      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'test@example.com' });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.message).toContain('password reset link has been sent');
    });
  });
});
