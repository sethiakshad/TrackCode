const {
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  generateResetToken,
  verifyResetToken,
} = require('../../src/services/authService');
const jwt = require('jsonwebtoken');

describe('Unit Tests: Authentication & Cryptographic Security Services', () => {
  describe('Password Hashing & Verification (Bcrypt)', () => {
    test('should hash plain-text password into secure salt hash', async () => {
      const rawPassword = 'SecurePassword!987';
      const hash = await hashPassword(rawPassword);

      expect(hash).toBeDefined();
      expect(typeof hash).toBe('string');
      expect(hash).not.toBe(rawPassword);
      // Bcrypt hash length is 60 chars
      expect(hash.startsWith('$2b$10$') || hash.startsWith('$2a$10$')).toBe(true);
    });

    test('should correctly verify valid password against hash', async () => {
      const password = 'SuperSecretToken#1';
      const hash = await hashPassword(password);

      const isValid = await comparePassword(password, hash);
      expect(isValid).toBe(true);
    });

    test('should reject invalid password against hash', async () => {
      const password = 'CorrectPassword123';
      const wrongPassword = 'WrongPassword456';
      const hash = await hashPassword(password);

      const isValid = await comparePassword(wrongPassword, hash);
      expect(isValid).toBe(false);
    });
  });

  describe('JWT Access Token Lifecycle', () => {
    test('should sign and verify valid access token payload', () => {
      const payload = { userId: 'usr-990-uuid', role: 'developer' };
      const token = generateAccessToken(payload);

      expect(typeof token).toBe('string');
      expect(token.split('.').length).toBe(3); // Header.Payload.Signature

      const decoded = verifyAccessToken(token);
      expect(decoded.userId).toBe(payload.userId);
      expect(decoded.role).toBe(payload.role);
      expect(decoded.exp).toBeDefined();
      expect(decoded.iat).toBeDefined();
    });

    test('should reject tampered access token signature', () => {
      const payload = { userId: 'usr-legit' };
      const token = generateAccessToken(payload);

      // Tamper signature by appending a character
      const tampered = token + 'manipulated';
      expect(() => verifyAccessToken(tampered)).toThrow();
    });

    test('should reject access token signed with wrong secret', () => {
      const tokenWithForeignSecret = jwt.sign(
        { userId: 'intruder' },
        'different-secret-key-that-does-not-match',
        { expiresIn: '15m' }
      );

      expect(() => verifyAccessToken(tokenWithForeignSecret)).toThrow(jwt.JsonWebTokenError);
    });
  });

  describe('JWT Refresh Token Lifecycle', () => {
    test('should sign and verify valid refresh token payload', () => {
      const payload = { userId: 'usr-refresh-100' };
      const token = generateRefreshToken(payload);

      const decoded = verifyRefreshToken(token);
      expect(decoded.userId).toBe(payload.userId);
    });

    test('should reject tampered refresh token', () => {
      const token = generateRefreshToken({ userId: 'usr-refresh-200' });
      const tampered = token.slice(0, -5) + 'xxxxx';

      expect(() => verifyRefreshToken(tampered)).toThrow();
    });
  });

  describe('Password Reset Token Lifecycle', () => {
    test('should generate and verify short-lived reset token', () => {
      const payload = { userId: 'usr-reset-300' };
      const token = generateResetToken(payload);

      const decoded = verifyResetToken(token);
      expect(decoded.userId).toBe(payload.userId);
    });

    test('should reject forged reset token', () => {
      expect(() => verifyResetToken('completely-invalid-jwt-token')).toThrow();
    });
  });
});
