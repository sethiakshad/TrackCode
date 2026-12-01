const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const matchingService = require('../backend/src/services/matchingService');

describe('Vector-Based 1v1 Matching Engine Tests', () => {
  it('extractPlayerVector should produce a 10-dimensional normalized vector in range [0, 1]', () => {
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
      },
    };

    const vector = matchingService.extractPlayerVector(mockProfile);
    assert.equal(vector.length, 10, 'Vector must have exactly 10 dimensions');
    vector.forEach((val, idx) => {
      assert.ok(val >= 0 && val <= 1, `Dimension ${idx} (${val}) must be in [0, 1]`);
    });
  });

  it('cosineSimilarity should return 1.0 for identical vectors and 0.0 for orthogonal vectors', () => {
    const v1 = [1, 0, 0, 0];
    const v2 = [1, 0, 0, 0];
    const v3 = [0, 1, 0, 0];

    const simIdentical = matchingService.cosineSimilarity(v1, v2);
    const simOrthogonal = matchingService.cosineSimilarity(v1, v3);

    assert.ok(Math.abs(simIdentical - 1.0) < 1e-6, 'Identical vectors must have cosine similarity 1.0');
    assert.ok(Math.abs(simOrthogonal - 0.0) < 1e-6, 'Orthogonal vectors must have cosine similarity 0.0');
  });

  it('fastUnitDotProduct should match standard cosineSimilarity for normalized unit vectors', () => {
    const rawA = [0.5, 0.8, 0.2, 0.4];
    const rawB = [0.4, 0.7, 0.3, 0.5];

    const unitA = matchingService.toUnitVector(rawA);
    const unitB = matchingService.toUnitVector(rawB);

    const standardSim = matchingService.cosineSimilarity(rawA, rawB);
    const fastSim = matchingService.fastUnitDotProduct(unitA, unitB);

    assert.ok(Math.abs(standardSim - fastSim) < 1e-5, 'Unit dot product must match cosine similarity');
  });

  it('euclideanDistance should return 0 for identical vectors and correct Euclidean norm', () => {
    const vA = [1, 2, 3];
    const vB = [4, 6, 3]; // delta = [3, 4, 0], dist = 5

    assert.equal(matchingService.euclideanDistance(vA, vA), 0);
    assert.equal(matchingService.euclideanDistance(vA, vB), 5);
  });

  it('calculateEloUpdate should correctly adjust ratings according to Elo formula', () => {
    // Equal players: expected probability = 0.50
    const ratingA = 1500;
    const ratingB = 1500;
    
    // Player A wins
    const winResult = matchingService.calculateEloUpdate(ratingA, ratingB, 1.0, 30, 30);
    assert.ok(winResult.playerA.delta > 0, 'Winner rating must increase');
    assert.ok(winResult.playerB.delta < 0, 'Loser rating must decrease');
    assert.equal(winResult.playerA.delta + winResult.playerB.delta, 0, 'Zero-sum rating transfer');

    // Draw
    const drawResult = matchingService.calculateEloUpdate(ratingA, ratingB, 0.5, 30, 30);
    assert.equal(drawResult.playerA.delta, 0, 'Equal rating draw results in 0 delta');
    assert.equal(drawResult.playerB.delta, 0, 'Equal rating draw results in 0 delta');
  });

  it('Dynamic K-factor should provide larger delta for placement players (<15 matches)', () => {
    const provisional = matchingService.calculateEloUpdate(1500, 1500, 1.0, 5, 5);
    const veteran = matchingService.calculateEloUpdate(1500, 1500, 1.0, 50, 50);

    assert.ok(provisional.playerA.delta > veteran.playerA.delta, 'Provisional player must have higher K-factor');
  });

  it('Optimized matching should find candidates and produce valid match scores', () => {
    const target = {
      userId: 'target_1',
      contestRating: 1600,
      vector: [0.53, 0.4, 0.6, 0.85, 0.8, 0.4, 0.7, 0.5, 0.6, 0.5],
    };
    target.unitVector = matchingService.toUnitVector(target.vector);

    const candidates = [
      { userId: 'c1', contestRating: 1620, vector: [0.54, 0.42, 0.6, 0.85, 0.8, 0.4, 0.7, 0.5, 0.6, 0.5] },
      { userId: 'c2', contestRating: 2400, vector: [0.80, 0.90, 0.8, 0.95, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9] },
      { userId: 'c3', contestRating: 1580, vector: [0.52, 0.38, 0.58, 0.82, 0.75, 0.45, 0.65, 0.5, 0.6, 0.5] },
      { userId: 'c4', contestRating: 1100, vector: [0.36, 0.15, 0.3, 0.70, 0.4, 0.2, 0.4, 0.3, 0.3, 0.3] },
    ];
    candidates.forEach(c => c.unitVector = matchingService.toUnitVector(c.vector));

    const result = matchingService.findMatchOptimized(target, candidates, 2);
    assert.equal(result.matches.length, 2);
    assert.equal(result.matches[0].player.userId, 'c1', 'Closest skill & rating must rank #1');
    assert.ok(result.matches[0].matchScore >= result.matches[1].matchScore, 'Ranked descending by matchScore');
  });

  it('Offline evaluation should compute Precision@K, Recall@K, and NDCG@K on synthetic pool', () => {
    const syntheticPool = [];
    for (let i = 0; i < 30; i++) {
      const rating = 1200 + (i % 6) * 150;
      const p = {
        userId: `synth_${i}`,
        contestRating: rating,
        vector: [rating / 3000, 0.4, 0.5, 0.8, 0.6, 0.4, 0.7, 0.5, 0.5, 0.5],
      };
      p.unitVector = matchingService.toUnitVector(p.vector);
      syntheticPool.push(p);
    }

    const evalReport = matchingService.evaluateMatchingQuality(syntheticPool, 3);
    assert.ok(evalReport.precisionAtK >= 0 && evalReport.precisionAtK <= 1.0, 'Precision@K must be in [0, 1]');
    assert.ok(evalReport.ndcgAtK >= 0 && evalReport.ndcgAtK <= 1.0, 'NDCG@K must be in [0, 1]');
    assert.ok(evalReport.evaluatedQueries > 0, 'Must evaluate valid queries');
  });
});

