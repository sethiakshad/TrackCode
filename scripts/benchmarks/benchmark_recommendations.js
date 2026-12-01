/**
 * Benchmark Script: Personalized Recommendation Engine
 * 
 * Measures:
 * 1. Cold (uncached scoring + problem catalog traversal) vs Warm (in-memory cached) latency.
 * 2. Recommendation generation throughput.
 * 3. Offline evaluation metrics (Precision@K, Recall@K, NDCG@K, Diversity, Difficulty Coverage).
 */

const recommendationService = require('../../backend/src/services/recommendationService');
const { MemoryCache } = require('../../backend/src/utils/cache');

function generateSyntheticStudentProfiles(count = 100) {
  const allTopics = ['Dynamic Programming', 'Graphs/Trees', 'Arrays', 'Binary Search', 'Greedy', 'Stacks/Queues'];
  const profiles = [];

  for (let i = 0; i < count; i++) {
    const rating = 1100 + Math.floor(Math.random() * 1100); // 1100 to 2200
    // Pick 1-2 random weak topics
    const weak1 = allTopics[Math.floor(Math.random() * allTopics.length)];
    let weak2 = allTopics[Math.floor(Math.random() * allTopics.length)];
    while (weak2 === weak1) {
      weak2 = allTopics[Math.floor(Math.random() * allTopics.length)];
    }

    profiles.push({
      userId: `synth_student_${i}`,
      contestRating: rating,
      targetWeakTopics: [weak1, weak2],
    });
  }

  return profiles;
}

function calculatePercentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

async function runRecommendationBenchmark() {
  console.log('================================================================');
  console.log('      PERSONALIZED RECOMMENDATION ENGINE BENCHMARK              ');
  console.log('================================================================');

  const iterations = 500;
  const syntheticProfiles = generateSyntheticStudentProfiles(100);

  // 1. Benchmark Uncached Computation (Cold scoring for every request)
  console.log(`\nBenchmarking Cold Recommendation Generation (${iterations} iterations)...`);
  const coldLatencies = [];
  const coldStart = process.hrtime.bigint();

  for (let i = 0; i < iterations; i++) {
    const u = syntheticProfiles[i % syntheticProfiles.length];
    const sTime = process.hrtime.bigint();

    // Direct scoring without cache
    const scored = recommendationService.CURATED_PROBLEM_CATALOG.map(p => {
      const isWeak = u.targetWeakTopics.includes(p.topic) ? 0.9 : 0.2;
      const diffAlign = recommendationService.calculateDifficultyAlignment(u.contestRating, p.targetRating);
      return { ...p, score: (0.60 * isWeak) + (0.40 * diffAlign) };
    });
    scored.sort((a, b) => b.score - a.score);
    const top5 = scored.slice(0, 5);

    const eTime = process.hrtime.bigint();
    coldLatencies.push(Number(eTime - sTime) / 1e6);
  }

  const coldTotalMs = Number(process.hrtime.bigint() - coldStart) / 1e6;
  const coldSorted = [...coldLatencies].sort((a, b) => a - b);
  const coldAvg = coldLatencies.reduce((a, b) => a + b, 0) / coldLatencies.length;
  const coldRps = Math.round(iterations / (coldTotalMs / 1000));

  // 2. Benchmark Cached Generation (Warm memory cache retrieval)
  console.log(`Benchmarking Cached Generation (${iterations} iterations)...`);
  const cache = new MemoryCache(300, 500);
  // Pre-seed cache
  syntheticProfiles.forEach(u => {
    cache.set(`rec:${u.userId}`, { userId: u.userId, count: 5 });
  });

  const warmLatencies = [];
  const warmStart = process.hrtime.bigint();

  for (let i = 0; i < iterations; i++) {
    const u = syntheticProfiles[i % syntheticProfiles.length];
    const sTime = process.hrtime.bigint();
    const item = cache.get(`rec:${u.userId}`);
    const eTime = process.hrtime.bigint();
    warmLatencies.push(Number(eTime - sTime) / 1e6);
  }

  const warmTotalMs = Number(process.hrtime.bigint() - warmStart) / 1e6;
  const warmSorted = [...warmLatencies].sort((a, b) => a - b);
  const warmAvg = warmLatencies.reduce((a, b) => a + b, 0) / warmLatencies.length;
  const warmRps = Math.round(iterations / (warmTotalMs / 1000));

  // 3. Offline Quality Evaluation
  console.log('\nRunning Offline Recommendation Evaluation Framework...');
  const quality = recommendationService.evaluateRecommendationEngine(syntheticProfiles, 5);

  const latencyReduction = parseFloat((((coldAvg - warmAvg) / coldAvg) * 100).toFixed(2));
  const throughputGain = parseFloat((((warmRps - coldRps) / coldRps) * 100).toFixed(2));

  console.log('\n---------------- RESULTS SUMMARY ----------------');
  console.log(`Evaluated Profiles: ${syntheticProfiles.length} | Test Iterations: ${iterations}`);
  console.log('\nMetric                   | Cold / Uncached | Warm / Cached    | Improvement');
  console.log('-------------------------|-----------------|------------------|------------');
  console.log(`Average Latency          | ${coldAvg.toFixed(4)} ms      | ${warmAvg.toFixed(4)} ms        | ${latencyReduction}% faster`);
  console.log(`Median (P50) Latency     | ${calculatePercentile(coldSorted, 50).toFixed(4)} ms      | ${calculatePercentile(warmSorted, 50).toFixed(4)} ms        | ${(((calculatePercentile(coldSorted, 50) - calculatePercentile(warmSorted, 50)) / calculatePercentile(coldSorted, 50)) * 100).toFixed(1)}%`);
  console.log(`P95 Latency              | ${calculatePercentile(coldSorted, 95).toFixed(4)} ms      | ${calculatePercentile(warmSorted, 95).toFixed(4)} ms        | ${(((calculatePercentile(coldSorted, 95) - calculatePercentile(warmSorted, 95)) / calculatePercentile(coldSorted, 95)) * 100).toFixed(1)}%`);
  console.log(`Throughput               | ${coldRps.toLocaleString()} req/s       | ${warmRps.toLocaleString()} req/s        | +${throughputGain}%`);

  console.log('\n--------- OFFLINE ALGORITHM QUALITY ---------');
  console.log(`Precision@5:             ${quality.precisionPercent} (${quality.precisionAtK})`);
  console.log(`Recall@5:                ${quality.recallPercent} (${quality.recallAtK})`);
  console.log(`NDCG@5:                  ${quality.ndcgScore}`);
  console.log(`Intra-List Diversity:    ${quality.diversityPercent} (${quality.diversityScore})`);
  console.log(`Difficulty Coverage:     ${quality.difficultyCoverage.join(', ')}`);
  console.log('================================================================\n');

  return {
    coldAvg,
    warmAvg,
    latencyReduction,
    coldRps,
    warmRps,
    quality,
  };
}

if (require.main === module) {
  runRecommendationBenchmark().catch(console.error);
}

module.exports = runRecommendationBenchmark;

