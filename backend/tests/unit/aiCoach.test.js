const aiProvider = require('../../src/services/aiProvider');
const ragKnowledgeService = require('../../src/services/ragKnowledgeService');

describe('Unit Tests: AI Coach & Context Optimization Engine', () => {
  describe('buildOptimizedUserContext (Payload Compression)', () => {
    test('should compress complex nested analytics into high-density structured context', () => {
      const mockRawAnalytics = {
        profile: {
          totalSolved: 342,
          currentStreak: 19,
          weeklyProgress: { daysActive: 5 },
        },
        leetcode: {
          solved: 250,
          ranking: 'Top 8.4%',
        },
        codeforces: {
          rating: 1540,
          maxRating: 1610,
        },
        github: {
          commits: 412,
          score: 88,
        },
        analytics: {
          topics: {
            'Dynamic Programming': { solved: 45, proficiency: 42 },
            'Graphs': { solved: 30, proficiency: 38 },
            'Arrays': { solved: 110, proficiency: 92 },
            'Strings': { solved: 80, proficiency: 85 },
            'Math': { solved: 50, proficiency: 78 },
          },
        },
      };

      const compressedContext = aiProvider.buildOptimizedUserContext(mockRawAnalytics);

      expect(typeof compressedContext).toBe('string');
      // Should include critical data points
      expect(compressedContext).toContain('Total Solved=342');
      expect(compressedContext).toContain('Current Streak=19d');
      expect(compressedContext).toContain('LeetCode: Solved=250');
      expect(compressedContext).toContain('Codeforces: Rating=1540, Peak=1610');
      expect(compressedContext).toContain('GitHub: Commits=412, Score=88');

      // Check Top Strengths detection (Arrays 92%, Strings 85%)
      expect(compressedContext).toContain('Top Strengths: Arrays (92%), Strings (85%)');

      // Check Target Weak Areas detection (Dynamic Programming 42%, Graphs 38%)
      expect(compressedContext).toContain('Target Weak Areas: Dynamic Programming (42%), Graphs (38%)');

      // Verify token footprint reduction: raw JSON string length vs compressed string length
      const rawJsonSize = JSON.stringify(mockRawAnalytics).length;
      const compressedSize = compressedContext.length;
      expect(compressedSize).toBeLessThan(rawJsonSize);
    });

    test('should handle empty or missing analytics payload without throwing', () => {
      const fallbackContext = aiProvider.buildOptimizedUserContext({});
      expect(typeof fallbackContext).toBe('string');
      expect(fallbackContext).toContain('Total Solved=0');
      expect(fallbackContext).toContain('Top Strengths: General Algorithms');
      expect(fallbackContext).toContain('Target Weak Areas: Dynamic Programming');
    });
  });

  describe('Deterministic Coaching & Fallback Logic', () => {
    test('_generateLocalCoachingFallback should synthesize actionable telemetry-based guidance', () => {
      const userData = {
        profile: { totalSolved: 180, currentStreak: 7 },
        codeforces: { rating: 1420 },
      };

      const advice = aiProvider._generateLocalCoachingFallback('How can I prepare for interviews?', userData);

      expect(advice).toContain('180 total problems');
      expect(advice).toContain('7 days');
      expect(advice).toContain('1420');
      expect(advice).toContain('Dynamic Programming');
    });

    test('generateWeeklyReport should return formatted progress insights', async () => {
      const report = await aiProvider.generateWeeklyReport({
        problemsSolvedCount: 14,
        strengths: ['Binary Search', 'Sliding Window'],
        weaknesses: ['Bit Manipulation'],
      });

      expect(report.overview).toContain('14 problems');
      expect(report.strengths).toEqual(['Binary Search', 'Sliding Window']);
      expect(report.weaknesses).toEqual(['Bit Manipulation']);
      expect(Array.isArray(report.actionPlan)).toBe(true);
      expect(report.actionPlan.length).toBeGreaterThanOrEqual(1);
    });

    test('generateRoadmap should construct a progressive 3-tier study curriculum', async () => {
      const roadmap = await aiProvider.generateRoadmap('Dynamic Programming');

      expect(roadmap.title).toBe('Dynamic Programming Mastery Roadmap');
      expect(Array.isArray(roadmap.steps)).toBe(true);
      expect(roadmap.steps.length).toBe(3);
      expect(roadmap.steps[0].stepOrder).toBe(1);
      expect(roadmap.steps[1].stepOrder).toBe(2);
      expect(roadmap.steps[2].stepOrder).toBe(3);
    });

    test('generateSummary should produce concise motivational progress summary', async () => {
      const summary = await aiProvider.generateSummary({
        totalSolved: 95,
        streak: 12,
      });

      expect(summary).toContain('95 problems');
      expect(summary).toContain('12-day streak');
    });

    test('generateSummary should extract activity.totalSolved and activity.currentStreak from getAISummary payload', async () => {
      const summary = await aiProvider.generateSummary({
        activity: { totalSolved: 1014, currentStreak: 5 },
        platforms: { leetcode: { solved: 600 }, codeforces: { rating: 1343 }, github: { commits: 180 } },
        topStrengths: ['Array', 'Dynamic Programming'],
      });

      expect(summary).toContain('1014 problems');
      expect(summary).toContain('5-day streak');
    });

    test('_generateLocalCoachingFallback should support GitHub and RAG knowledge payloads cleanly', () => {
      const ragKb = {
        leetcode: { username: 'sethiakshad', problems_solved: 600, contest_rating: 2124 },
        codeforces: { username: 'sethiakshad', problems_solved: 414, contest_rating: 1343 },
        github: { username: 'sethiakshad', public_repos: 12, total_commits: 180, contribution_streak: 5 },
        repositories: [{ repo_name: 'TrackCode', language: 'JavaScript', stars: 3 }],
        masteries: [{ topic: 'Dynamic Programming', solved: 115, accuracy: 90 }],
      };

      const ghReply = aiProvider._generateLocalCoachingFallback('Review my GitHub repositories', ragKb);
      expect(ghReply).toContain('@sethiakshad');
      expect(ghReply).toContain('180 total commits');
      expect(ghReply).toContain('TrackCode');

      const dpReply = aiProvider._generateLocalCoachingFallback('Analyze my DP weakness', ragKb);
      expect(dpReply).toContain('1014 total problems');
      expect(dpReply).toContain('115 problems');
    });
  });

  describe('RAG Knowledge Base Retrieval Engine', () => {
    test('buildRagPromptContext should synthesize multi-platform profile, submissions, contests, and GitHub context', () => {
      const kb = {
        user: { username: 'Akshad', email: 'akshad@example.com' },
        leetcode: { username: 'sethiakshad', problems_solved: 600, easy: 165, medium: 331, hard: 104, contest_rating: 2124, ranking: 150552, acceptance_rate: 62.5 },
        codeforces: { username: 'sethiakshad', problems_solved: 414, contest_rating: 1343, max_rating: 1363 },
        github: { username: 'sethiakshad', public_repos: 12, followers: 10, total_stars: 4, total_commits: 180, contribution_streak: 5 },
        repositories: [{ repo_name: 'TrackCode', language: 'JavaScript', stars: 2, commits: 95 }],
        masteries: [
          { topic: 'Array', solved: 335, accuracy: 90 },
          { topic: 'Dynamic Programming', solved: 115, accuracy: 90 },
          { topic: 'Dp', solved: 33, accuracy: 0 },
        ],
        contests: [
          { contests: { name: 'Weekly Contest 523', platform: 'leetcode' }, date: '2026-10-11', rank: 564, solved: 3, old_rating: 2097, new_rating: 2124 },
        ],
        recentSubmissions: {
          leetcode: [{ platform: 'LeetCode', title: 'Edit Distance', status: 'Accepted', lang: 'cpp', date: '2026-11-30' }],
          codeforces: [{ platform: 'Codeforces', title: '1900C - Anji Binary Tree', rating: 1300, tags: ['dp', 'trees'], status: 'OK', lang: 'GNU C++20', date: '2026-11-29' }],
        },
        dailyStats: [{ problems_solved: 4, commits: 3 }],
        goals: [{ goal: 'Reach Specialist', progress: 1343, target: 1400, completed: false }],
        dashboard: { streak: 5 },
      };

      const ctx = ragKnowledgeService.buildRagPromptContext(kb, 'Analyze my DP weakness');

      expect(ctx).toContain('LeetCode (@sethiakshad), Codeforces (@sethiakshad), GitHub (@sethiakshad)');
      expect(ctx).toContain('Total Verified Solved: 1014 problems');
      expect(ctx).toContain('TrackCode [JavaScript]');
      expect(ctx).toContain('Weekly Contest 523');
      expect(ctx).toContain('Edit Distance');
      expect(ctx).toContain('1900C - Anji Binary Tree');
      expect(ctx).toContain('QUERY RETRIEVAL SLICE: DYNAMIC PROGRAMMING');
    });
  });
});
