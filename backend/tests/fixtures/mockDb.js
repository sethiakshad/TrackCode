/**
 * Safe In-Memory Database Fixtures & Mock Layer for Testing.
 * 
 * Ensures tests NEVER connect to or modify production / remote Supabase data.
 * All state is kept completely in memory and can be cleanly reset before each test.
 */

const bcrypt = require('bcrypt');
const DEFAULT_HASH = bcrypt.hashSync('Password123', 10);

class MockDatabase {
  constructor() {
    this.tables = {};
    this.failureMode = false;
    this.failureError = new Error('Database connection failed');
    this.reset();
  }

  reset() {
    this.failureMode = false;
    this.tables = {
      users: [
        {
          id: 'test-user-id-1',
          username: 'testuser',
          email: 'test@example.com',
          avatar: 'https://example.com/avatar.png',
          bio: 'Competitive programmer and full stack developer',
          role: 'user',
          is_verified: true,
          created_at: new Date('2026-01-01T00:00:00Z'),
          updated_at: new Date('2026-01-01T00:00:00Z'),
        },
        {
          id: 'test-user-id-2',
          username: 'opponent_coder',
          email: 'opponent@example.com',
          avatar: 'https://example.com/avatar2.png',
          bio: 'Algorithms enthusiast',
          role: 'user',
          is_verified: true,
          created_at: new Date('2026-01-02T00:00:00Z'),
          updated_at: new Date('2026-01-02T00:00:00Z'),
        },
      ],
      auth_users: [
        {
          id: 'test-user-id-1',
          email: 'test@example.com',
          // bcrypt hash for 'Password123'
          encrypted_password: DEFAULT_HASH,
        },
      ],
      leetcode_profiles: [
        {
          id: 'lc-profile-1',
          user_id: 'test-user-id-1',
          username: 'testuser_lc',
          ranking: 15000,
          contest_rating: 1850,
          problems_solved: 550,
          easy: 150,
          medium: 300,
          hard: 100,
          synced_at: new Date('2026-10-01T00:00:00Z'),
        },
        {
          id: 'lc-profile-2',
          user_id: 'test-user-id-2',
          username: 'opponent_lc',
          ranking: 20000,
          contest_rating: 1820,
          problems_solved: 500,
          easy: 140,
          medium: 280,
          hard: 80,
          synced_at: new Date('2026-10-01T00:00:00Z'),
        },
      ],
      codeforces_profiles: [
        {
          id: 'cf-profile-1',
          user_id: 'test-user-id-1',
          username: 'testuser_cf',
          ranking: 1650,
          max_rating: 1750,
          contest_rating: 1650,
          problems_solved: 320,
          synced_at: new Date('2026-10-01T00:00:00Z'),
        },
      ],
      github_profiles: [
        {
          id: 'gh-profile-1',
          user_id: 'test-user-id-1',
          github_id: BigInt(12345678),
          username: 'testuser_gh',
          avatar: 'https://avatars.githubusercontent.com/u/12345678',
          followers: 15,
          following: 10,
          public_repos: 20,
          total_commits: 450,
          total_stars: 25,
          contribution_streak: 12,
          synced_at: new Date('2026-10-01T00:00:00Z'),
        },
      ],
      dashboard_summary: [
        {
          user_id: 'test-user-id-1',
          total_solved: 870,
          contest_rating: 1850,
          github_score: 95,
          streak: 14,
          weekly_progress: {
            contests_attended: 25,
            cf_contests_attended: 15,
            longest_streak: 30,
          },
          updated_at: new Date('2026-10-01T00:00:00Z'),
        },
        {
          user_id: 'test-user-id-2',
          total_solved: 500,
          contest_rating: 1820,
          github_score: 80,
          streak: 5,
          weekly_progress: {
            contests_attended: 10,
          },
          updated_at: new Date('2026-10-01T00:00:00Z'),
        },
      ],
      topic_mastery: [
        { id: 'tm-1', user_id: 'test-user-id-1', topic: 'Dynamic Programming', solved: 45, accuracy: 65.0, mastery_score: 65.0 },
        { id: 'tm-2', user_id: 'test-user-id-1', topic: 'Array', solved: 120, accuracy: 92.0, mastery_score: 92.0 },
        { id: 'tm-3', user_id: 'test-user-id-1', topic: 'String', solved: 80, accuracy: 88.0, mastery_score: 88.0 },
        { id: 'tm-4', user_id: 'test-user-id-1', topic: 'Tree', solved: 60, accuracy: 82.0, mastery_score: 82.0 },
        { id: 'tm-5', user_id: 'test-user-id-1', topic: 'Graph', solved: 40, accuracy: 70.0, mastery_score: 70.0 },
        { id: 'tm-6', user_id: 'test-user-id-1', topic: 'Math', solved: 50, accuracy: 85.0, mastery_score: 85.0 },
        { id: 'tm-7', user_id: 'test-user-id-1', topic: 'Greedy', solved: 55, accuracy: 80.0, mastery_score: 80.0 },
        { id: 'tm-8', user_id: 'test-user-id-1', topic: 'Binary Search', solved: 50, accuracy: 85.0, mastery_score: 85.0 },
      ],
      contests: [
        {
          id: 'contest-1',
          name: 'Weekly Contest 400',
          platform: 'leetcode',
          start_time: new Date('2026-09-01T00:00:00Z'),
          duration: 5400,
        },
        {
          id: 'contest-2',
          name: 'Codeforces Round 950 (Div. 2)',
          platform: 'codeforces',
          start_time: new Date('2026-09-15T00:00:00Z'),
          duration: 7200,
        },
      ],
      contest_history: [
        {
          id: 'ch-1',
          user_id: 'test-user-id-1',
          contest_id: 'contest-1',
          old_rating: 1800,
          new_rating: 1850,
          rank: 450,
          solved: 3,
          penalty: 45,
          date: new Date('2026-09-01T00:00:00Z'),
          contests: { name: 'Weekly Contest 400', platform: 'leetcode' },
        },
        {
          id: 'ch-2',
          user_id: 'test-user-id-1',
          contest_id: 'contest-2',
          old_rating: 1600,
          new_rating: 1650,
          rank: 820,
          solved: 4,
          penalty: 60,
          date: new Date('2026-09-15T00:00:00Z'),
          contests: { name: 'Codeforces Round 950 (Div. 2)', platform: 'codeforces' },
        },
      ],
      daily_stats: [
        { id: 'ds-1', user_id: 'test-user-id-1', date: new Date('2026-10-01T00:00:00Z'), problems_solved: 5, commits: 8, contests_played: 0 },
        { id: 'ds-2', user_id: 'test-user-id-1', date: new Date('2026-10-02T00:00:00Z'), problems_solved: 3, commits: 4, contests_played: 0 },
        { id: 'ds-3', user_id: 'test-user-id-1', date: new Date('2026-10-03T00:00:00Z'), problems_solved: 6, commits: 12, contests_played: 1 },
      ],
      friends: [
        {
          id: 'friendship-1',
          user_id: 'test-user-id-1',
          friend_id: 'test-user-id-2',
          created_at: new Date('2026-01-05T00:00:00Z'),
          users_friends_friend_idTousers: {
            id: 'test-user-id-2',
            username: 'opponent_coder',
            email: 'opponent@example.com',
            avatar: 'https://example.com/avatar2.png',
            bio: 'Algorithms enthusiast',
          },
        },
      ],
      friend_requests: [
        {
          id: 'freq-1',
          sender: 'test-user-id-2',
          receiver: 'test-user-id-1',
          status: 'pending',
          created_at: new Date('2026-02-01T00:00:00Z'),
          users_friend_requests_senderTousers: {
            id: 'test-user-id-2',
            username: 'opponent_coder',
            avatar: 'https://example.com/avatar2.png',
          },
        },
      ],
      goals: [
        {
          id: 'goal-1',
          user_id: 'test-user-id-1',
          title: 'Solve 3 Medium DP problems',
          target: 3,
          current: 2,
          is_completed: false,
          created_at: new Date(),
        },
      ],
      achievements: [
        { id: 'ach-1', title: 'Century Solver', description: 'Solve 100 problems', badge_icon: 'trophy' },
      ],
      user_achievements: [
        { id: 'uach-1', user_id: 'test-user-id-1', achievement_id: 'ach-1', earned_at: new Date('2026-05-01T00:00:00Z') },
      ],
      contest_predictions: [
        { id: 'pred-1', user_id: 'test-user-id-1', contest_id: 'contest-1', predicted_rank: 400, predicted_rating: 1870 },
      ],
      problems: [],
      recommendations: [],
      conversations: [],
      conversation_participants: [],
      messages: [],
      roadmaps: [],
      roadmap_steps: [],
      ai_reports: [],
      notifications: [],
    };
  }

  setFailureMode(shouldFail, error = null) {
    this.failureMode = shouldFail;
    if (error) this.failureError = error;
  }

  getTableName(model) {
    const tableMap = {
      public_users: 'users',
      auth_users: 'auth_users',
      public_refresh_tokens: 'refresh_tokens',
    };
    return tableMap[model] || model;
  }

  createProxy() {
    const self = this;
    return new Proxy({}, {
      get(_, modelName) {
        if (modelName === '$transaction') {
          return async (fn) => {
            if (self.failureMode) throw self.failureError;
            if (typeof fn === 'function') return fn(self.createProxy());
            if (Array.isArray(fn)) return Promise.all(fn);
          };
        }
        if (modelName === '$connect' || modelName === '$disconnect') {
          return async () => {};
        }

        const table = self.getTableName(modelName);
        if (!self.tables[table]) {
          self.tables[table] = [];
        }

        return {
          async findUnique(args = {}) {
            if (self.failureMode) throw self.failureError;
            const rows = self.tables[table];
            const { where } = args;
            if (!where) return null;

            return rows.find(r => {
              for (const [k, v] of Object.entries(where)) {
                if (typeof v === 'object' && v !== null && !(v instanceof Date)) {
                  // Compound key
                  for (const [ck, cv] of Object.entries(v)) {
                    if (r[ck] !== cv) return false;
                  }
                } else if (r[k] !== v) {
                  return false;
                }
              }
              return true;
            }) || null;
          },

          async findFirst(args = {}) {
            if (self.failureMode) throw self.failureError;
            const rows = self.tables[table];
            const { where } = args;
            if (!where) return rows[0] || null;

            return rows.find(r => {
              for (const [k, v] of Object.entries(where)) {
                if (r[k] !== v) return false;
              }
              return true;
            }) || null;
          },

          async findMany(args = {}) {
            if (self.failureMode) throw self.failureError;
            let rows = [...self.tables[table]];
            const { where, take, skip } = args;

            if (where) {
              rows = rows.filter(r => {
                for (const [k, v] of Object.entries(where)) {
                  if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
                    if (v.in && Array.isArray(v.in) && !v.in.includes(r[k])) return false;
                    if (v.not && r[k] === v.not) return false;
                    if (v.gte && r[k] < v.gte) return false;
                    if (v.lte && r[k] > v.lte) return false;
                    if (v.gt && r[k] <= v.gt) return false;
                    if (v.lt && r[k] >= v.lt) return false;
                    if (v.contains && !String(r[k] || '').toLowerCase().includes(String(v.contains).toLowerCase())) return false;
                  } else if (r[k] !== v) {
                    return false;
                  }
                }
                return true;
              });
            }

            if (skip) rows = rows.slice(skip);
            if (take) rows = rows.slice(0, take);
            return rows;
          },

          async create(args = {}) {
            if (self.failureMode) throw self.failureError;
            const rows = self.tables[table];
            const record = {
              id: args.data?.id || `gen-${table}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
              created_at: new Date(),
              updated_at: new Date(),
              ...args.data,
            };
            rows.push(record);
            return record;
          },

          async update(args = {}) {
            if (self.failureMode) throw self.failureError;
            const rows = self.tables[table];
            const { where, data } = args;
            const idx = rows.findIndex(r => {
              for (const [k, v] of Object.entries(where)) {
                if (r[k] !== v) return false;
              }
              return true;
            });

            if (idx === -1) {
              const err = new Error(`Record to update not found in ${table}`);
              err.statusCode = 404;
              throw err;
            }

            // Handle atomic operations like increment
            const updated = { ...rows[idx] };
            for (const [dk, dv] of Object.entries(data)) {
              if (dv && typeof dv === 'object' && dv.increment !== undefined) {
                updated[dk] = (updated[dk] || 0) + dv.increment;
              } else {
                updated[dk] = dv;
              }
            }
            updated.updated_at = new Date();
            rows[idx] = updated;
            return updated;
          },

          async upsert(args = {}) {
            if (self.failureMode) throw self.failureError;
            const { where, create: createData, update: updateData } = args;
            const existing = await this.findUnique({ where });
            if (existing) {
              return this.update({ where, data: updateData });
            } else {
              return this.create({ data: createData });
            }
          },

          async delete(args = {}) {
            if (self.failureMode) throw self.failureError;
            const rows = self.tables[table];
            const { where } = args;
            const idx = rows.findIndex(r => {
              for (const [k, v] of Object.entries(where)) {
                if (r[k] !== v) return false;
              }
              return true;
            });
            if (idx === -1) return null;
            const [removed] = rows.splice(idx, 1);
            return removed;
          },

          async deleteMany(args = {}) {
            if (self.failureMode) throw self.failureError;
            const { where } = args;
            if (!where) {
              const count = self.tables[table].length;
              self.tables[table] = [];
              return { count };
            }
            const before = self.tables[table].length;
            self.tables[table] = self.tables[table].filter(r => {
              for (const [k, v] of Object.entries(where)) {
                if (r[k] === v) return false;
              }
              return true;
            });
            return { count: before - self.tables[table].length };
          },

          async count(args = {}) {
            if (self.failureMode) throw self.failureError;
            const rows = await this.findMany(args);
            return rows.length;
          },
        };
      },
    });
  }
}

const mockDb = new MockDatabase();

module.exports = {
  MockDatabase,
  mockDb,
};
