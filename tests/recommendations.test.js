const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const recommendationService = require('../backend/src/services/recommendationService');

describe('Personalized Recommendation Engine Tests', () => {
  it('calculateDifficultyAlignment should peak when problem rating is slightly above user rating', () => {
    const userRating = 1500;
    const sweetSpotRating = 1550;
    const tooEasyRating = 1000;
    const tooHardRating = 2300;

    const alignSweetSpot = recommendationService.calculateDifficultyAlignment(userRating, sweetSpotRating);
    const alignTooEasy = recommendationService.calculateDifficultyAlignment(userRating, tooEasyRating);
    const alignTooHard = recommendationService.calculateDifficultyAlignment(userRating, tooHardRating);

    assert.ok(alignSweetSpot > alignTooEasy, 'Sweet spot must score higher than too easy');
    assert.ok(alignSweetSpot > alignTooHard, 'Sweet spot must score higher than too hard');
    assert.ok(Math.abs(alignSweetSpot - 1.0) < 0.01, 'Exact sweet spot must score ~1.0');
  });

  it('calculateTopicWeakness should return higher weakness score for lower mastery', () => {
    const topicMasteries = [
      { topic: 'Dynamic Programming', mastery_score: 30 },
      { topic: 'Arrays', mastery_score: 95 },
    ];

    const dpWeakness = recommendationService.calculateTopicWeakness('Dynamic Programming', topicMasteries);
    const arrayWeakness = recommendationService.calculateTopicWeakness('Arrays', topicMasteries);

    assert.ok(dpWeakness > arrayWeakness, 'Low mastery topic must have higher weakness score');
    assert.equal(dpWeakness, 0.70, '100 - 30 = 70% weakness');
    assert.equal(arrayWeakness, 0.10, 'Minimum floor applied');
  });

  it('Curated problem catalog should contain standard problems across all primary topics', () => {
    const catalog = recommendationService.CURATED_PROBLEM_CATALOG;
    assert.ok(catalog.length >= 20, 'Catalog must contain at least 20 problems');

    const topics = new Set(catalog.map(p => p.topic));
    assert.ok(topics.has('Dynamic Programming'), 'Must include Dynamic Programming');
    assert.ok(topics.has('Graphs/Trees'), 'Must include Graphs/Trees');
    assert.ok(topics.has('Arrays'), 'Must include Arrays');
    assert.ok(topics.has('Binary Search'), 'Must include Binary Search');
    assert.ok(topics.has('Greedy'), 'Must include Greedy');
    assert.ok(topics.has('Stacks/Queues'), 'Must include Stacks/Queues');

    const difficulties = new Set(catalog.map(p => p.difficulty));
    assert.ok(difficulties.has('Easy'));
    assert.ok(difficulties.has('Medium'));
    assert.ok(difficulties.has('Hard'));
  });

  it('Offline evaluation should calculate Precision@K, Recall@K, NDCG@K, Diversity and Coverage', () => {
    const syntheticUsers = [
      { contestRating: 1400, targetWeakTopics: ['Dynamic Programming'] },
      { contestRating: 1600, targetWeakTopics: ['Graphs/Trees', 'Binary Search'] },
      { contestRating: 1850, targetWeakTopics: ['Greedy', 'Dynamic Programming'] },
      { contestRating: 1200, targetWeakTopics: ['Arrays', 'Stacks/Queues'] },
    ];

    const evalReport = recommendationService.evaluateRecommendationEngine(syntheticUsers, 5);

    assert.ok(evalReport.precisionAtK > 0, 'Precision@K must be positive');
    assert.ok(evalReport.recallAtK > 0, 'Recall@K must be positive');
    assert.ok(evalReport.ndcgAtK > 0 && evalReport.ndcgAtK <= 1.0, 'NDCG@K must be in [0, 1]');
    assert.ok(evalReport.diversityScore > 0, 'Diversity score must be positive');
    assert.ok(evalReport.difficultyCoverage.length > 0, 'Must cover multiple difficulties');
  });
});

