/**
 * Jest Global Test Setup.
 * 
 * 1. Configures isolated test environment variables.
 * 2. Mocks Prisma / Database layer with in-memory fixtures (never touches production data).
 * 3. Resets caches and rate-limit counters before each test.
 */

process.env.NODE_ENV = 'test';
process.env.PORT = '5099';
process.env.JWT_ACCESS_SECRET = 'test-jwt-access-secret-super-secure-key-32';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-super-secure-key-32';
process.env.ACCESS_TOKEN_EXPIRY = '15m';
process.env.REFRESH_TOKEN_EXPIRY = '7d';
process.env.SUPABASE_URL = 'https://mock-supabase.test.co';
process.env.SUPABASE_KEY = 'mock-supabase-key';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { mockDb } = require('./fixtures/mockDb');
const { analyticsCache, dashboardCache, leaderboardCache } = require('../src/utils/cache');
const { authLimiter, defaultLimiter, syncLimiter } = require('../src/middleware/rateLimiter');

// Globally mock Prisma client with our in-memory MockDatabase
jest.mock('../src/config/prisma', () => {
  return mockDb.createProxy();
});

// Globally mock Supabase client to avoid external network calls during tests
jest.mock('@supabase/supabase-js', () => {
  return {
    createClient: () => ({
      auth: {
        admin: {
          createUser: async ({ email, password, user_metadata }) => ({
            data: { user: { id: 'mock-sb-user-id', email } },
            error: null,
          }),
          updateUserById: async () => ({ data: {}, error: null }),
        },
        signInWithPassword: async ({ email, password }) => {
          if (password === 'WrongPassword' || password === 'invalid') {
            return { data: null, error: { message: 'Invalid email or password.' } };
          }
          return {
            data: { user: { id: 'test-user-id-1', email } },
            error: null,
          };
        },
      },
    }),
  };
});

// Suppress console.log/console.warn in tests unless explicitly enabled
const originalConsoleLog = console.log;
const originalConsoleWarn = console.warn;

beforeAll(() => {
  console.log = jest.fn();
  console.warn = jest.fn();
});

afterAll(() => {
  console.log = originalConsoleLog;
  console.warn = originalConsoleWarn;
});

beforeEach(() => {
  // Clean reset of in-memory database
  mockDb.reset();

  // Clear in-memory caches
  analyticsCache.flush();
  dashboardCache.flush();
  leaderboardCache.flush();

  // Reset rate-limit counters
  authLimiter.reset();
  defaultLimiter.reset();
  syncLimiter.reset();
});
