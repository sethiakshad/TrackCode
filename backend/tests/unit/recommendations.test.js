/**
 * Unit Tests: Personalized Recommendation Engine & Ranking Logic.
 */

const recommendationService = require('../../src/services/recommendationService');

describe('Unit Tests: Personalized Recommendation Engine & Ranking', () => {
  describe('Difficulty Calibration', () => {
    it('should assign maximum alignment to problems in the Zone of Proximal Development', () => {
      const userRating = 1600;
      const sweetSpotRating = 1650; // User rating + 50
      const tooEasy = 1000;
      const tooHard = 2400;

      const sweetAlignment = recommendationService.calculateDifficultyAlignment(userRating, sweetSpotRating);
      const easyAlignment = recommendationService.calculateDifficultyAlignment(userRating, tooEasy);
      const hardAlignment = recommendationService.calculateDifficultyAlignment(userRating, tooHard);

      expect(sweetAlignment).toBeCloseTo(1.0, 2);
      expect(sweetAlignment).toBeGreaterThan(easyAlignment);
      expect(sweetAlignment).toBeGreaterThan(hardAlignment);
    });

    it('should smoothly decrease alignment score as problem rating deviates from target', () => {
      const userRating = 1500;
      const delta100 = recommendationService.calculateDifficultyAlignment(userRating, 1650);
      const delta300 = recommendationService.calculateDifficultyAlignment(userRating, 1850);
      const delta600 = recommendationService.calculateDifficultyAlignment(userRating, 2150);

      expect(delta100).toBeGreaterThan(delta300);
      expect(delta300).toBeGreaterThan(delta600);
    });
  });

  describe('Topic Weakness Scoring', () => {
    it('should assign higher weakness scores to lower mastery topics', () => {
      const topicMasteries = [
        { topic: 'Dynamic Programming', mastery_score: 25.0 },
        { topic: 'Arrays', mastery_score: 90.0 },
      ];

      const dpWeakness = recommendationService.calculateTopicWeakness('Dynamic Programming', topicMasteries);
      const arrayWeakness = recommendationService.calculateTopicWeakness('Arrays', topicMasteries);

      expect(dpWeakness).toBe(0.75); // (100 - 25) / 100
      expect(arrayWeakness).toBe(0.10); // Clamped minimum floor
      expect(dpWeakness).toBeGreaterThan(arrayWeakness);
    });

    it('should handle unpracticed topics with default moderate weakness score', () => {
      const topicMasteries = [{ topic: 'Arrays', mastery_score: 80 }];
      const unknownWeakness = recommendationService.calculateTopicWeakness('Graphs', topicMasteries);
      expect(unknownWeakness).toBe(0.70);
    });
  });

  describe('Curated Problem Catalog & Offline Evaluation Framework', () => {
    it('should contain problems covering all primary DSA topics and difficulty levels', () => {
      const catalog = recommendationService.CURATED_PROBLEM_CATALOG;
      expect(catalog.length).toBeGreaterThanOrEqual(20);

      const difficulties = new Set(catalog.map(p => p.difficulty));
      expect(difficulties.has('Easy')).toBe(true);
      expect(difficulties.has('Medium')).toBe(true);
      expect(difficulties.has('Hard')).toBe(true);

      const topics = new Set(catalog.map(p => p.topic));
      expect(topics.has('Dynamic Programming')).toBe(true);
      expect(topics.has('Graphs/Trees')).toBe(true);
      expect(topics.has('Arrays')).toBe(true);
      expect(topics.has('Binary Search')).toBe(true);
    });

    it('evaluateRecommendationEngine should compute valid Precision@K, Recall@K, NDCG@K, Diversity and Coverage', () => {
      const syntheticProfiles = [
        { contestRating: 1400, targetWeakTopics: ['Dynamic Programming'] },
        { contestRating: 1600, targetWeakTopics: ['Graphs/Trees', 'Binary Search'] },
        { contestRating: 1850, targetWeakTopics: ['Greedy', 'Dynamic Programming'] },
      ];

      const evaluation = recommendationService.evaluateRecommendationEngine(syntheticProfiles, 5);

      expect(evaluation.topK).toBe(5);
      expect(evaluation.precisionAtK).toBeGreaterThan(0);
      expect(evaluation.recallAtK).toBeGreaterThan(0);
      expect(evaluation.ndcgAtK).toBeGreaterThan(0);
      expect(evaluation.ndcgAtK).toBeLessThanOrEqual(1.0);
      expect(evaluation.diversityScore).toBeGreaterThan(0);
      expect(evaluation.difficultyCoverage.length).toBeGreaterThan(0);
    });
  });
});
