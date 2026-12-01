const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../backend/.env') });
const authService = require('../backend/src/services/authService');

describe('Authentication & Security Services Tests', () => {
  it('hashPassword and comparePassword should correctly hash and verify passwords', async () => {
    const plainText = 'TestPassword123!';
    const hash = await authService.hashPassword(plainText);

    assert.notEqual(hash, plainText, 'Hash must not equal plaintext');
    assert.ok(hash.startsWith('$2'), 'Must be a valid bcrypt hash');

    const isValid = await authService.comparePassword(plainText, hash);
    assert.equal(isValid, true, 'Correct password must verify as true');

    const isInvalid = await authService.comparePassword('WrongPassword!', hash);
    assert.equal(isInvalid, false, 'Incorrect password must verify as false');
  });

  it('generateAccessToken and verifyAccessToken should generate and verify valid JWTs', () => {
    const payload = { userId: 'usr_abc_123', email: 'test@example.com' };
    const token = authService.generateAccessToken(payload);

    assert.ok(typeof token === 'string', 'Token must be a string');
    assert.ok(token.split('.').length === 3, 'Token must have 3 JWT segments');

    const decoded = authService.verifyAccessToken(token);
    assert.equal(decoded.userId, payload.userId);
    assert.equal(decoded.email, payload.email);
  });

  it('generateRefreshToken and verifyRefreshToken should generate and verify valid refresh tokens', () => {
    const payload = { userId: 'usr_abc_123' };
    const token = authService.generateRefreshToken(payload);

    assert.ok(typeof token === 'string');
    const decoded = authService.verifyRefreshToken(token);
    assert.equal(decoded.userId, payload.userId);
  });

  it('verifyAccessToken should reject forged tokens', () => {
    const forgedToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.forged_signature';
    assert.throws(() => {
      authService.verifyAccessToken(forgedToken);
    }, /invalid token|invalid signature/);
  });
});
