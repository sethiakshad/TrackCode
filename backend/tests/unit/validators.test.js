const express = require('express');
const request = require('supertest');
const {
  validateRegister,
  validateLogin,
  validateForgotPassword,
  validateResetPassword,
} = require('../../src/validators/authValidator');
const {
  validateUpdateProfile,
  validateChangePassword,
} = require('../../src/validators/profileValidator');

describe('Unit Tests: Request Input Validators & Sanitization', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());

    // Register routes with validators
    app.post('/test/register', validateRegister, (req, res) => res.json({ ok: true, data: req.body }));
    app.post('/test/login', validateLogin, (req, res) => res.json({ ok: true, data: req.body }));
    app.post('/test/forgot-password', validateForgotPassword, (req, res) => res.json({ ok: true }));
    app.post('/test/reset-password', validateResetPassword, (req, res) => res.json({ ok: true }));
    app.patch('/test/profile', validateUpdateProfile, (req, res) => res.json({ ok: true }));
    app.put('/test/change-password', validateChangePassword, (req, res) => res.json({ ok: true }));
  });

  describe('authValidator', () => {
    describe('validateRegister', () => {
      test('should accept valid registration payload and normalize email', async () => {
        const res = await request(app)
          .post('/test/register')
          .send({
            email: 'Developer.Test@Example.COM',
            password: 'StrongPassword1',
            name: 'John Doe',
          });

        expect(res.statusCode).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.email).toBe('developer.test@example.com');
      });

      test('should reject invalid email format', async () => {
        const res = await request(app)
          .post('/test/register')
          .send({
            email: 'not-an-email',
            password: 'ValidPassword1',
          });

        expect(res.statusCode).toBe(400);
        expect(res.body.status).toBe('error');
        expect(res.body.errors.some(e => e.field === 'email')).toBe(true);
      });

      test('should reject passwords shorter than 8 characters', async () => {
        const res = await request(app)
          .post('/test/register')
          .send({
            email: 'user@example.com',
            password: 'pass1',
          });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.some(e => e.message.includes('at least 8 characters'))).toBe(true);
      });

      test('should reject passwords lacking numbers', async () => {
        const res = await request(app)
          .post('/test/register')
          .send({
            email: 'user@example.com',
            password: 'PasswordNoDigits',
          });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.some(e => e.message.includes('at least one number'))).toBe(true);
      });
    });

    describe('validateLogin', () => {
      test('should reject empty password', async () => {
        const res = await request(app)
          .post('/test/login')
          .send({
            email: 'coder@trackcode.io',
            password: '',
          });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.some(e => e.field === 'password')).toBe(true);
      });
    });

    describe('validateForgotPassword & validateResetPassword', () => {
      test('validateForgotPassword should reject invalid email', async () => {
        const res = await request(app)
          .post('/test/forgot-password')
          .send({ email: 'bad-email' });

        expect(res.statusCode).toBe(400);
      });

      test('validateResetPassword should require token and strong new password', async () => {
        const res = await request(app)
          .post('/test/reset-password')
          .send({ token: '', newPassword: 'short' });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe('profileValidator', () => {
    describe('validateUpdateProfile', () => {
      test('should allow valid username, bio, and avatar URL', async () => {
        const res = await request(app)
          .patch('/test/profile')
          .send({
            username: 'valid_coder_99',
            bio: 'Full-stack software engineer',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
          });

        expect(res.statusCode).toBe(200);
      });

      test('should reject username containing illegal special characters', async () => {
        const res = await request(app)
          .patch('/test/profile')
          .send({ username: 'bad user!@#' });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.some(e => e.message.includes('alphanumeric characters and underscores'))).toBe(true);
      });

      test('should reject username shorter than 3 characters', async () => {
        const res = await request(app)
          .patch('/test/profile')
          .send({ username: 'ab' });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.some(e => e.message.includes('at least 3 characters'))).toBe(true);
      });

      test('should reject invalid avatar URL', async () => {
        const res = await request(app)
          .patch('/test/profile')
          .send({ avatar: 'not-a-valid-url' });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.some(e => e.message.includes('Avatar must be a valid URL'))).toBe(true);
      });
    });

    describe('validateChangePassword', () => {
      test('should reject missing current password or weak new password', async () => {
        const res = await request(app)
          .put('/test/change-password')
          .send({ currentPassword: '', newPassword: 'abc' });

        expect(res.statusCode).toBe(400);
        expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
      });
    });
  });
});
