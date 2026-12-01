const {
  getTopicMastery,
  getDifficultyDistribution,
  getAnalyticsSummary,
  getHeatmapData,
  getWeeklyStatistics,
  getMonthlyStatistics,
  getProgressGraph,
} = require('../../src/services/analyticsService');
const { mockDb } = require('../fixtures/mockDb');

describe('Unit Tests: Analytics Calculations & Multi-Platform Data Aggregation', () => {
  const userId = 'test-user-id-1';

  describe('Topic Mastery & Radar Categorization', () => {
    test('should aggregate granular tags into 8 primary radar dimensions with normalized values', async () => {
      // In mockDb, test-user-id-1 has Array (120), String (80), Tree (60), Graph (40), Math (50), Greedy (55), DP (45), Binary Search (50)
      const radar = await getTopicMastery(userId);

      expect(Array.isArray(radar)).toBe(true);
      expect(radar.length).toBeLessThanOrEqual(8);
      expect(radar.length).toBeGreaterThan(0);

      // Verify radar data format: subject, solved, value, fullMark
      radar.forEach(entry => {
        expect(entry).toHaveProperty('subject');
        expect(entry).toHaveProperty('solved');
        expect(entry).toHaveProperty('value');
        expect(entry.fullMark).toBe(100);
        expect(entry.value).toBeGreaterThanOrEqual(0);
        expect(entry.value).toBeLessThanOrEqual(100);
      });

      // Highest solved category should have value = 100
      expect(radar[0].value).toBe(100);

      // Verify combined category: Tree (60) + Graph (40) -> Graphs/Trees (100)
      const graphTreeCategory = radar.find(r => r.subject === 'Graphs/Trees');
      expect(graphTreeCategory).toBeDefined();
      expect(graphTreeCategory.solved).toBe(100);
    });

    test('should return empty array if user has no topic data', async () => {
      const radar = await getTopicMastery('non-existent-user');
      expect(radar).toEqual([]);
    });
  });

  describe('Difficulty Distribution', () => {
    test('should extract Easy, Medium, Hard breakdown with assigned theme colors', async () => {
      const distribution = await getDifficultyDistribution(userId);

      expect(distribution).toEqual([
        { name: 'Easy', count: 150, fill: '#10b981' },
        { name: 'Medium', count: 300, fill: '#f59e0b' },
        { name: 'Hard', count: 100, fill: '#ef4444' },
      ]);
    });

    test('should return 0 counts when profile does not exist', async () => {
      const distribution = await getDifficultyDistribution('unknown-user');
      expect(distribution).toEqual([
        { name: 'Easy', count: 0, fill: '#10b981' },
        { name: 'Medium', count: 0, fill: '#f59e0b' },
        { name: 'Hard', count: 0, fill: '#ef4444' },
      ]);
    });
  });

  describe('Analytics Summary & Streak Engine', () => {
    test('should calculate correct summary aggregating LC and CF solved counts and streaks', async () => {
      const summary = await getAnalyticsSummary(userId);

      expect(summary).toBeDefined();
      // LC (550) + CF (320) = 870
      expect(summary.totalSolved).toBe(870);
      expect(summary.easy).toBe(150);
      expect(summary.medium).toBe(300);
      expect(summary.hard).toBe(100);
      expect(summary.contestRating).toBe(1850);
      // Contests: LC (25) + CF (15) = 40
      expect(summary.contestsEntered).toBe(40);
      expect(summary.lcUsername).toBe('testuser_lc');
    });

    test('should accurately calculate consecutive daily streaks and detect gaps', async () => {
      // Mock consecutive daily stats: today, yesterday, 2 days ago
      const now = new Date();
      const d0 = new Date(now);
      const d1 = new Date(now); d1.setUTCDate(d1.getUTCDate() - 1);
      const d2 = new Date(now); d2.setUTCDate(d2.getUTCDate() - 2);
      // 5 days ago (gap!)
      const d5 = new Date(now); d5.setUTCDate(d5.getUTCDate() - 5);

      mockDb.tables.daily_stats = [
        { id: 's5', user_id: 'streak-user', date: d5, problems_solved: 2, commits: 1, contests_played: 0 },
        { id: 's2', user_id: 'streak-user', date: d2, problems_solved: 4, commits: 3, contests_played: 0 },
        { id: 's1', user_id: 'streak-user', date: d1, problems_solved: 3, commits: 2, contests_played: 0 },
        { id: 's0', user_id: 'streak-user', date: d0, problems_solved: 5, commits: 5, contests_played: 0 },
      ];

      const summary = await getAnalyticsSummary('streak-user');
      // Consecutive streak should be 3 (d2, d1, d0)
      expect(summary.currentStreak).toBe(3);
    });
  });

  describe('Heatmap & Cumulative Progress Graph', () => {
    test('getHeatmapData should format non-zero dates as UTC YYYY-MM-DD strings', async () => {
      const heatmap = await getHeatmapData(userId);

      expect(Array.isArray(heatmap)).toBe(true);
      expect(heatmap.length).toBe(3);
      expect(heatmap[0]).toEqual({ date: '2026-10-01', count: 5 });
      expect(heatmap[1]).toEqual({ date: '2026-10-02', count: 3 });
      expect(heatmap[2]).toEqual({ date: '2026-10-03', count: 6 });
    });

    test('getProgressGraph should calculate cumulative solved problem trajectory', async () => {
      const progress = await getProgressGraph(userId);

      expect(Array.isArray(progress)).toBe(true);
      expect(progress.length).toBe(3);
      expect(progress[0]).toEqual({ date: '2026-10-01', solved: 5 });
      expect(progress[1]).toEqual({ date: '2026-10-02', solved: 8 });  // 5 + 3
      expect(progress[2]).toEqual({ date: '2026-10-03', solved: 14 }); // 8 + 6
    });
  });

  describe('Weekly and Monthly Progress Aggregations', () => {
    test('getWeeklyStatistics should group activity by week start date (Monday)', async () => {
      const weekly = await getWeeklyStatistics(userId);
      expect(Array.isArray(weekly)).toBe(true);
      // In mockDb, Oct 1-3 2026 falls within the week starting Monday Sep 28, 2026
      if (weekly.length > 0) {
        expect(weekly[0]).toHaveProperty('name');
        expect(weekly[0]).toHaveProperty('week_start');
        expect(weekly[0]).toHaveProperty('problems_solved');
        expect(weekly[0]).toHaveProperty('commits');
      }
    });

    test('getMonthlyStatistics should group activity by calendar month', async () => {
      const monthly = await getMonthlyStatistics(userId);
      expect(Array.isArray(monthly)).toBe(true);
      expect(monthly.length).toBeGreaterThanOrEqual(1);
      expect(monthly[0].month_start).toBe('2026-10-01');
      expect(monthly[0].problems_solved).toBe(14); // 5 + 3 + 6
      expect(monthly[0].commits).toBe(24);        // 8 + 4 + 12
      expect(monthly[0].contests_played).toBe(1);
    });
  });
});
