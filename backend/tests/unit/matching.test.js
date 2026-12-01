/**
 * Unit Tests: 10-Dimensional Vector Similarity, Matchmaking & Elo Ratings.
 */

const matchingService = require('../../src/services/matchingService');

describe('Unit Tests: 10-D Vector Skill Similarity & Matchmaking', () => {
  describe('extractPlayerVector & Normalization', () => {
    it('should extract a 10-dimensional vector normalized within [0, 1]', () => {
      const mockProfile = {
        contestRating: 1850,
        problemsSolved: 450,
        easy: 100,
        medium: 250,
        hard: 100,
        accuracy: 88.5,
        topics: {
          'Dynamic Programming': 75,
          'Graphs/Trees': 60,
          'Arrays': 90,
          'Math': 80,
          'Binary Search': 70,
          'Stacks/Queues': 65,
        },
      };

      const vector = matchingService.extractPlayerVector(mockProfile);
      expect(vector).toHaveLength(10);
      vector.forEach((dim, idx) => {
        expect(dim).toBeGreaterThanOrEqual(0);
        expect(dim).toBeLessThanOrEqual(1.0);
      });
    });

    it('should handle zero, missing or extreme values gracefully', () => {
      const emptyProfile = {};
      const vector = matchingService.extractPlayerVector(emptyProfile);
      expect(vector).toHaveLength(10);
      expect(vector[0]).toBeGreaterThan(0); // Uses default fallback rating 1200
      expect(vector[1]).toBe(0); // 0 problems solved

      const extremeProfile = { contestRating: 4000, problemsSolved: 5000, accuracy: 150 };
      const extremeVector = matchingService.extractPlayerVector(extremeProfile);
      extremeVector.forEach((val) => {
        expect(val).toBeLessThanOrEqual(1.0);
      });
    });
  });

  describe('Vector Similarity Metrics', () => {
    it('cosineSimilarity should return 1.0 for identical vectors and 0.0 for orthogonal vectors', () => {
      const vA = [1, 0, 0, 0];
      const vB = [1, 0, 0, 0];
      const vC = [0, 1, 0, 0];

      expect(matchingService.cosineSimilarity(vA, vB)).toBeCloseTo(1.0, 5);
      expect(matchingService.cosineSimilarity(vA, vC)).toBeCloseTo(0.0, 5);
    });

    it('fastUnitDotProduct should be mathematically equivalent to cosineSimilarity for unit vectors', () => {
      const v1 = [0.5, 0.3, 0.8, 0.2];
      const v2 = [0.4, 0.6, 0.7, 0.1];

      const u1 = matchingService.toUnitVector(v1);
      const u2 = matchingService.toUnitVector(v2);

      const standardCos = matchingService.cosineSimilarity(v1, v2);
      const fastDot = matchingService.fastUnitDotProduct(u1, u2);

      expect(fastDot).toBeCloseTo(standardCos, 5);
    });

    it('euclideanDistance should compute correct geometric distance', () => {
      const u = [0, 0, 0];
      const v = [3, 4, 0]; // 3-4-5 right triangle

      expect(matchingService.euclideanDistance(u, u)).toBe(0);
      expect(matchingService.euclideanDistance(u, v)).toBe(5);
    });

    it('calculateMatchScore should combine skill alignment (70%) and rating proximity (30%)', () => {
      const u = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
      const v = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];

      // Exact match: cosSim = 1.0, delta = 0 => score = 100
      const perfectScore = matchingService.calculateMatchScore(u, v, 1500, 1500);
      expect(perfectScore).toBe(100.0);

      // Same skill vector, but 500 rating gap => rating proximity = 1 - (500/1000) = 0.5
      // Expected: 70 * 1.0 + 30 * 0.5 = 85.0
      const ratingGapScore = matchingService.calculateMatchScore(u, v, 1500, 2000);
      expect(ratingGapScore).toBe(85.0);
    });
  });

  describe('Dynamic Elo Rating Engine', () => {
    it('should correctly calculate expected scores and win/loss rating deltas', () => {
      const ratingA = 1600;
      const ratingB = 1600;

      // Equal ratings: expected probability = 0.50
      const winResult = matchingService.calculateEloUpdate(ratingA, ratingB, 1.0, 30, 30);
      expect(winResult.playerA.newRating).toBeGreaterThan(ratingA);
      expect(winResult.playerB.newRating).toBeLessThan(ratingB);
      expect(winResult.playerA.delta + winResult.playerB.delta).toBe(0); // Zero-sum exchange
      expect(winResult.outcome).toBe('player_a_won');

      // Draw between equal players
      const drawResult = matchingService.calculateEloUpdate(ratingA, ratingB, 0.5, 30, 30);
      expect(drawResult.playerA.delta).toBe(0);
      expect(drawResult.playerB.delta).toBe(0);
      expect(drawResult.outcome).toBe('draw');
    });

    it('should grant higher rating gains for upsetting a higher-rated opponent', () => {
      const underdogRating = 1300;
      const favoriteRating = 1800;

      const underdogWin = matchingService.calculateEloUpdate(underdogRating, favoriteRating, 1.0, 30, 30);
      const favoriteWin = matchingService.calculateEloUpdate(favoriteRating, underdogRating, 1.0, 30, 30);

      expect(underdogWin.playerA.delta).toBeGreaterThan(favoriteWin.playerA.delta);
    });

    it('should scale K-factor dynamically based on match experience and rating tier', () => {
      const provisionalMatch = matchingService.calculateEloUpdate(1500, 1500, 1.0, 5, 5); // K=32
      const veteranMatch = matchingService.calculateEloUpdate(1500, 1500, 1.0, 50, 50); // K=24
      const masterMatch = matchingService.calculateEloUpdate(2400, 2400, 1.0, 100, 100); // K=16

      expect(provisionalMatch.playerA.delta).toBeGreaterThan(veteranMatch.playerA.delta);
      expect(veteranMatch.playerA.delta).toBeGreaterThan(masterMatch.playerA.delta);
    });
  });

  describe('Matchmaking Search & Quality Evaluation', () => {
    it('findMatchOptimized should retrieve the closest opponents within rating window', () => {
      const target = {
        userId: 'target_player',
        contestRating: 1600,
        vector: [0.5, 0.5, 0.5, 0.8, 0.7, 0.6, 0.7, 0.5, 0.6, 0.5],
      };
      target.unitVector = matchingService.toUnitVector(target.vector);

      const candidates = [
        { userId: 'c1', contestRating: 1620, vector: [0.5, 0.5, 0.5, 0.8, 0.7, 0.6, 0.7, 0.5, 0.6, 0.5] },
        { userId: 'c2', contestRating: 2500, vector: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9] },
        { userId: 'c3', contestRating: 1590, vector: [0.49, 0.49, 0.49, 0.79, 0.69, 0.59, 0.69, 0.49, 0.59, 0.49] },
        { userId: 'c4', contestRating: 900, vector: [0.2, 0.2, 0.2, 0.5, 0.3, 0.2, 0.3, 0.2, 0.2, 0.2] },
      ];
      candidates.forEach(c => c.unitVector = matchingService.toUnitVector(c.vector));

      const res = matchingService.findMatchOptimized(target, candidates, 2, 300);
      expect(res.matches).toHaveLength(2);
      expect(['c1', 'c3']).toContain(res.matches[0].player.userId);
      expect(res.matches[0].matchScore).toBeGreaterThanOrEqual(res.matches[1].matchScore);
    });

    it('evaluateMatchingQuality should compute valid Precision@K and NDCG@K metrics', () => {
      const pool = [];
      for (let i = 0; i < 20; i++) {
        const rating = 1200 + (i % 5) * 100;
        const p = {
          userId: `eval_player_${i}`,
          contestRating: rating,
          vector: [rating / 3000, 0.4, 0.5, 0.8, 0.6, 0.4, 0.7, 0.5, 0.5, 0.5],
        };
        p.unitVector = matchingService.toUnitVector(p.vector);
        pool.push(p);
      }

      const quality = matchingService.evaluateMatchingQuality(pool, 3);
      expect(quality.precisionAtK).toBeGreaterThanOrEqual(0);
      expect(quality.precisionAtK).toBeLessThanOrEqual(1.0);
      expect(quality.ndcgAtK).toBeGreaterThanOrEqual(0);
      expect(quality.ndcgAtK).toBeLessThanOrEqual(1.0);
      expect(quality.topK).toBe(3);
    });
  });
});
