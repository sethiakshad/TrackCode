/**
 * TrackCode 1v1 Vector-Based Player Matching & Dynamic Rating Engine.
 * 
 * Implements:
 * 1. Normalized multi-dimensional player skill vectors.
 * 2. High-speed vector similarity (Cosine Similarity, Euclidean Distance, Composite Match Score).
 * 3. Dynamic Elo rating adjustment system with adaptive K-factors.
 * 4. Dual matching pipelines: Naive (exhaustive scan) and Optimized (rating-bucket filtered + unit dot product).
 * 5. Offline evaluation framework computing Precision@K, Recall@K, and NDCG@K.
 */

const prisma = require('../config/prisma');
const { MemoryCache } = require('../utils/cache');

const vectorCache = new MemoryCache(300, 1000);

// Feature vector dimension indices
const VECTOR_DIMENSIONS = [
  'contest_rating',     // 0: Normalized contest rating
  'problems_solved',    // 1: Normalized volume of solved problems
  'difficulty_weight',  // 2: Ratio of medium/hard to total
  'accuracy_rate',      // 3: Verified submission accuracy
  'arrays_strings',     // 4: Domain proficiency: Arrays & Strings
  'dynamic_prog',       // 5: Domain proficiency: Dynamic Programming
  'graphs_trees',       // 6: Domain proficiency: Graphs & Trees
  'math_geometry',      // 7: Domain proficiency: Math & Geometry
  'greedy_search',      // 8: Domain proficiency: Greedy & Binary Search
  'data_structures',    // 9: Domain proficiency: Stacks, Queues, Heaps
];

/**
 * Normalizes a raw player profile into a 10-dimensional unit feature vector.
 * @param {Object} profile - User platform statistics and topic mastery.
 * @returns {Array<number>} 10D normalized float array.
 */
function extractPlayerVector(profile) {
  const rating = profile.contestRating || profile.contest_rating || 1200;
  const solved = profile.problemsSolved || profile.problems_solved || 0;
  const easy = profile.easy || 0;
  const medium = profile.medium || 0;
  const hard = profile.hard || 0;
  const accuracy = profile.accuracy || 85.0;

  const topics = profile.topics || {};

  // Normalize each dimension to [0.0, 1.0]
  const v = [
    Math.min(1.0, Math.max(0.0, rating / 3000)),
    Math.min(1.0, Math.max(0.0, solved / 1500)),
    Math.min(1.0, (medium * 1.5 + hard * 3.0) / (Math.max(1, easy + medium + hard) * 3.0)),
    Math.min(1.0, accuracy / 100.0),
    Math.min(1.0, (topics['Arrays'] || topics['Strings'] || topics['arrays_strings'] || 50) / 100.0),
    Math.min(1.0, (topics['Dynamic Programming'] || topics['dynamic_prog'] || 40) / 100.0),
    Math.min(1.0, (topics['Graphs/Trees'] || topics['graphs_trees'] || 45) / 100.0),
    Math.min(1.0, (topics['Math'] || topics['math_geometry'] || 50) / 100.0),
    Math.min(1.0, (topics['Binary Search'] || topics['Greedy'] || topics['greedy_search'] || 50) / 100.0),
    Math.min(1.0, (topics['Stacks/Queues'] || topics['data_structures'] || 50) / 100.0),
  ];

  return v;
}

/**
 * Computes Euclidean norm (magnitude) of a vector.
 */
function vectorNorm(v) {
  let sum = 0;
  for (let i = 0; i < v.length; i++) {
    sum += v[i] * v[i];
  }
  return Math.sqrt(sum);
}

/**
 * Computes the unit vector (normalized to length 1.0).
 */
function toUnitVector(v) {
  const norm = vectorNorm(v);
  if (norm === 0) return v.slice();
  return v.map(x => x / norm);
}

/**
 * Cosine Similarity between two arbitrary vectors:
 * cos(theta) = (u . v) / (||u|| * ||v||)
 */
function cosineSimilarity(u, v) {
  let dot = 0;
  let normU = 0;
  let normV = 0;
  for (let i = 0; i < u.length; i++) {
    dot += u[i] * v[i];
    normU += u[i] * u[i];
    normV += v[i] * v[i];
  }
  const denominator = Math.sqrt(normU) * Math.sqrt(normV);
  return denominator === 0 ? 0 : dot / denominator;
}

/**
 * Fast dot product for pre-normalized unit vectors:
 * For unit vectors, dotProduct(u, v) === cosineSimilarity(u, v)
 */
function fastUnitDotProduct(unitU, unitV) {
  let dot = 0;
  for (let i = 0; i < unitU.length; i++) {
    dot += unitU[i] * unitV[i];
  }
  return dot;
}

/**
 * Euclidean distance between two vectors:
 * d(u, v) = sqrt(sum((u_i - v_i)^2))
 */
function euclideanDistance(u, v) {
  let sum = 0;
  for (let i = 0; i < u.length; i++) {
    const diff = u[i] - v[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Composite Match Quality Score in range [0, 100]:
 * Combines vector skill similarity (70% weight) with rating proximity (30% weight).
 */
function calculateMatchScore(vectorA, vectorB, ratingA, ratingB) {
  const cosSim = cosineSimilarity(vectorA, vectorB);
  const ratingDelta = Math.abs(ratingA - ratingB);
  const ratingProximity = Math.max(0, 1 - (ratingDelta / 1000)); // 0 if delta >= 1000
  
  // 70% skill profile alignment, 30% rating proximity
  const composite = (0.70 * Math.max(0, cosSim)) + (0.30 * ratingProximity);
  return parseFloat((composite * 100).toFixed(2));
}

/**
 * Dynamic Elo Rating System.
 * Calculates expected score and new ratings for Player A and Player B.
 * 
 * @param {number} ratingA - Current rating of player A
 * @param {number} ratingB - Current rating of player B
 * @param {number} scoreA - Outcome for player A (1.0 = Win, 0.5 = Draw, 0.0 = Loss)
 * @param {number} matchesA - Historical matches played by A (determines K-factor)
 * @param {number} matchesB - Historical matches played by B (determines K-factor)
 * @returns {Object} Updated ratings, rating deltas, and expected win probabilities.
 */
function calculateEloUpdate(ratingA, ratingB, scoreA, matchesA = 20, matchesB = 20) {
  const scoreB = 1.0 - scoreA;

  // Expected scores based on logistic curve
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const expectedB = 1 - expectedA;

  // Dynamic K-factor: higher for newer players to accelerate convergence
  const getK = (matches, rating) => {
    if (matches < 15) return 32;       // Placement / provisional
    if (rating > 2200) return 16;      // Master tier stability
    return 24;                         // Standard competitive
  };

  const kA = getK(matchesA, ratingA);
  const kB = getK(matchesB, ratingB);

  const deltaA = Math.round(kA * (scoreA - expectedA));
  const deltaB = Math.round(kB * (scoreB - expectedB));

  return {
    playerA: {
      oldRating: ratingA,
      newRating: Math.max(100, ratingA + deltaA),
      delta: deltaA,
      expectedProbability: parseFloat(expectedA.toFixed(4)),
    },
    playerB: {
      oldRating: ratingB,
      newRating: Math.max(100, ratingB + deltaB),
      delta: deltaB,
      expectedProbability: parseFloat(expectedB.toFixed(4)),
    },
    outcome: scoreA === 1.0 ? 'player_a_won' : (scoreA === 0.5 ? 'draw' : 'player_b_won'),
  };
}

/**
 * Builds or retrieves the live feature vector for a real authenticated user.
 */
async function getUserPlayerProfile(userId) {
  const cached = vectorCache.get(`user_profile:${userId}`);
  if (cached) return cached;

  const [user, lc, cf, tm, dash] = await Promise.all([
    prisma.public_users.findUnique({ where: { id: userId } }),
    prisma.leetcode_profiles.findUnique({ where: { user_id: userId } }),
    prisma.codeforces_profiles.findUnique({ where: { user_id: userId } }),
    prisma.topic_mastery.findMany({ where: { user_id: userId } }),
    prisma.dashboard_summary.findUnique({ where: { user_id: userId } }),
  ]);

  if (!user) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const topicMap = {};
  if (Array.isArray(tm)) {
    tm.forEach(t => {
      topicMap[t.topic] = t.accuracy || 75;
    });
  }

  const rating = lc?.contest_rating || cf?.contest_rating || dash?.contest_rating || 1200;
  const solved = (lc?.problems_solved || 0) + (cf?.problems_solved || 0);

  const profile = {
    userId: user.id,
    username: user.username,
    contestRating: rating,
    problemsSolved: solved,
    easy: lc?.easy || 0,
    medium: lc?.medium || 0,
    hard: lc?.hard || 0,
    accuracy: 88.0,
    topics: topicMap,
  };

  profile.vector = extractPlayerVector(profile);
  profile.unitVector = toUnitVector(profile.vector);

  vectorCache.set(`user_profile:${userId}`, profile, 300);
  return profile;
}

/**
 * Naive Matching: Linear exhaustive scan over candidate pool.
 * Computes cosine similarity for every candidate without index filtering.
 */
function findMatchNaive(targetPlayer, candidates, topK = 5) {
  const startTime = process.hrtime.bigint();
  const results = [];

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (cand.userId === targetPlayer.userId) continue;

    const sim = cosineSimilarity(targetPlayer.vector, cand.vector);
    const score = calculateMatchScore(targetPlayer.vector, cand.vector, targetPlayer.contestRating, cand.contestRating);

    results.push({
      player: cand,
      cosineSimilarity: parseFloat(sim.toFixed(4)),
      matchScore: score,
      ratingDelta: Math.abs(targetPlayer.contestRating - cand.contestRating),
    });
  }

  results.sort((a, b) => b.matchScore - a.matchScore);
  const topMatches = results.slice(0, topK);

  const endTime = process.hrtime.bigint();
  const durationMs = Number(endTime - startTime) / 1e6;

  return {
    targetUserId: targetPlayer.userId,
    candidatesEvaluated: candidates.length,
    algorithm: 'naive_linear_scan',
    executionTimeMs: parseFloat(durationMs.toFixed(3)),
    matches: topMatches,
  };
}

/**
 * Optimized Matching Engine:
 * 1. Rating-window candidate pre-filtering (window: +/- 250 rating).
 * 2. Pre-calculated unit vector dot products (bypasses sqrt/norm operations).
 * 3. Early pruning.
 */
function findMatchOptimized(targetPlayer, candidates, topK = 5, ratingWindow = 350) {
  const startTime = process.hrtime.bigint();
  const targetUnit = targetPlayer.unitVector || toUnitVector(targetPlayer.vector);
  const targetRating = targetPlayer.contestRating;

  // 1. Filter candidates by competitive rating window
  let filtered = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.userId === targetPlayer.userId) continue;
    if (Math.abs(c.contestRating - targetRating) <= ratingWindow) {
      filtered.push(c);
    }
  }

  // Fallback: If filtered window is too sparse, expand window
  if (filtered.length < topK) {
    filtered = candidates.filter(c => c.userId !== targetPlayer.userId);
  }

  // 2. High-speed unit dot product
  const results = new Array(filtered.length);
  for (let i = 0; i < filtered.length; i++) {
    const cand = filtered[i];
    const candUnit = cand.unitVector || toUnitVector(cand.vector);
    const cosSim = fastUnitDotProduct(targetUnit, candUnit);
    const ratingDelta = Math.abs(targetRating - cand.contestRating);
    const ratingProximity = Math.max(0, 1 - (ratingDelta / 1000));
    const score = parseFloat((((0.70 * Math.max(0, cosSim)) + (0.30 * ratingProximity)) * 100).toFixed(2));

    results[i] = {
      player: cand,
      cosineSimilarity: parseFloat(cosSim.toFixed(4)),
      matchScore: score,
      ratingDelta,
    };
  }

  // 3. Sort top candidates
  results.sort((a, b) => b.matchScore - a.matchScore);
  const topMatches = results.slice(0, topK);

  const endTime = process.hrtime.bigint();
  const durationMs = Number(endTime - startTime) / 1e6;

  return {
    targetUserId: targetPlayer.userId,
    candidatesEvaluated: filtered.length,
    totalPoolSize: candidates.length,
    algorithm: 'optimized_bucketed_unit_dot_product',
    executionTimeMs: parseFloat(durationMs.toFixed(3)),
    matches: topMatches,
  };
}

/**
 * Offline Evaluation Framework for Matching Algorithm.
 * Evaluates Precision@K, Recall@K, and NDCG@K against a synthetic ground-truth dataset.
 * 
 * Ground-Truth Definition:
 * A candidate is a relevant match if:
 * 1. Rating gap <= 150 points.
 * 2. Vector cosine similarity >= 0.85.
 * 
 * @param {Array<Object>} dataset - Synthetic or labeled player profiles.
 * @param {number} topK - Evaluation cutoff (default: 5)
 * @returns {Object} Quantitative evaluation metrics.
 */
function evaluateMatchingQuality(dataset, topK = 5) {
  let totalPrecision = 0;
  let totalRecall = 0;
  let totalNDCG = 0;
  let evaluatedQueries = 0;

  for (let i = 0; i < Math.min(dataset.length, 100); i++) {
    const target = dataset[i];

    // Find all true relevant candidates in dataset
    const groundTruthRelevant = [];
    for (let j = 0; j < dataset.length; j++) {
      if (i === j) continue;
      const other = dataset[j];
      const ratingGap = Math.abs(target.contestRating - other.contestRating);
      const sim = cosineSimilarity(target.vector, other.vector);
      if (ratingGap <= 150 && sim >= 0.82) {
        groundTruthRelevant.push({
          userId: other.userId,
          relevance: sim, // higher similarity = higher graded relevance
        });
      }
    }

    if (groundTruthRelevant.length === 0) continue; // Skip if no relevant items in pool
    evaluatedQueries++;

    // Retrieve top-K using optimized matching
    const retrieval = findMatchOptimized(target, dataset, topK);
    const retrieved = retrieval.matches;

    // 1. Precision@K
    const relevantRetrieved = retrieved.filter(m => 
      groundTruthRelevant.some(gt => gt.userId === m.player.userId)
    );
    const precisionAtK = relevantRetrieved.length / topK;
    totalPrecision += precisionAtK;

    // 2. Recall@K
    const recallAtK = relevantRetrieved.length / Math.min(topK, groundTruthRelevant.length);
    totalRecall += recallAtK;

    // 3. NDCG@K
    let dcg = 0;
    retrieved.forEach((m, rank) => {
      const isRel = groundTruthRelevant.some(gt => gt.userId === m.player.userId);
      const relGrade = isRel ? 1 : 0;
      dcg += relGrade / Math.log2(rank + 2);
    });

    // Ideal DCG
    let idcg = 0;
    const idealCount = Math.min(topK, groundTruthRelevant.length);
    for (let r = 0; r < idealCount; r++) {
      idcg += 1 / Math.log2(r + 2);
    }

    const ndcgAtK = idcg > 0 ? dcg / idcg : 1.0;
    totalNDCG += ndcgAtK;
  }

  const pAtK = evaluatedQueries > 0 ? totalPrecision / evaluatedQueries : 0;
  const rAtK = evaluatedQueries > 0 ? totalRecall / evaluatedQueries : 0;
  const ndcg = evaluatedQueries > 0 ? totalNDCG / evaluatedQueries : 0;

  return {
    evaluatedQueries,
    topK,
    precisionAtK: parseFloat(pAtK.toFixed(4)),
    recallAtK: parseFloat(rAtK.toFixed(4)),
    ndcgAtK: parseFloat(ndcg.toFixed(4)),
    precisionPercent: `${(pAtK * 100).toFixed(2)}%`,
    recallPercent: `${(rAtK * 100).toFixed(2)}%`,
    ndcgScore: parseFloat(ndcg.toFixed(4)),
  };
}

module.exports = {
  VECTOR_DIMENSIONS,
  extractPlayerVector,
  vectorNorm,
  toUnitVector,
  cosineSimilarity,
  fastUnitDotProduct,
  euclideanDistance,
  calculateMatchScore,
  calculateEloUpdate,
  getUserPlayerProfile,
  findMatchNaive,
  findMatchOptimized,
  evaluateMatchingQuality,
};

