/**
 * Benchmark Script: 1v1 Vector-Based Player Matching Engine
 * 
 * Compares Naive Exhaustive Scan vs. Optimized Bucketed Unit Dot Product.
 * Evaluates:
 * 1. Query execution latency (Avg, P50, P95, P99).
 * 2. Search throughput (candidate profiles evaluated / sec).
 * 3. Offline evaluation metrics (Precision@K, Recall@K, NDCG@K).
 */

const matchingService = require('../../backend/src/services/matchingService');

function generateSyntheticDataset(count = 500) {
  const dataset = [];
  const topics = ['Arrays', 'Dynamic Programming', 'Graphs/Trees', 'Math', 'Greedy', 'Stacks/Queues'];

  for (let i = 0; i < count; i++) {
    // Multi-modal distribution of player ratings
    const baseRating = 1000 + Math.floor(Math.random() * 1400); // 1000 to 2400
    const solved = Math.floor((baseRating / 2400) * 800) + Math.floor(Math.random() * 150);

    const topicProficiencies = {};
    topics.forEach(t => {
      topicProficiencies[t] = Math.min(100, Math.max(10, Math.floor((baseRating / 24) + (Math.random() * 30 - 15))));
    });

    const p = {
      userId: `synth_player_${i}`,
      username: `coder_${i}`,
      contestRating: baseRating,
      problemsSolved: solved,
      easy: Math.floor(solved * 0.4),
      medium: Math.floor(solved * 0.45),
      hard: Math.floor(solved * 0.15),
      accuracy: 75 + Math.random() * 20,
      topics: topicProficiencies,
    };

    p.vector = matchingService.extractPlayerVector(p);
    p.unitVector = matchingService.toUnitVector(p.vector);
    dataset.push(p);
  }

  return dataset;
}

function calculatePercentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

async function runMatchingBenchmark() {
  console.log('================================================================');
  console.log('       1v1 VECTOR-BASED MATCHING ENGINE BENCHMARK               ');
  console.log('================================================================');

  const poolSize = 500;
  const iterations = 500;
  console.log(`Generating synthetic candidate pool: ${poolSize} player profiles...`);
  const candidates = generateSyntheticDataset(poolSize);

  const sampleTarget = candidates[0];

  // 1. Benchmark Naive Algorithm
  console.log(`\nBenchmarking Naive Linear Scan (${iterations} iterations)...`);
  const naiveLatencies = [];
  const naiveStart = process.hrtime.bigint();

  for (let i = 0; i < iterations; i++) {
    const target = candidates[i % candidates.length];
    const res = matchingService.findMatchNaive(target, candidates, 5);
    naiveLatencies.push(res.executionTimeMs);
  }

  const naiveTotalMs = Number(process.hrtime.bigint() - naiveStart) / 1e6;
  const naiveSorted = [...naiveLatencies].sort((a, b) => a - b);
  const naiveAvg = naiveLatencies.reduce((a, b) => a + b, 0) / naiveLatencies.length;
  const naiveThroughput = Math.round((poolSize * iterations) / (naiveTotalMs / 1000));

  // 2. Benchmark Optimized Algorithm
  console.log(`Benchmarking Optimized Bucketed Unit Dot Product (${iterations} iterations)...`);
  const optLatencies = [];
  const optStart = process.hrtime.bigint();

  for (let i = 0; i < iterations; i++) {
    const target = candidates[i % candidates.length];
    const res = matchingService.findMatchOptimized(target, candidates, 5, 300);
    optLatencies.push(res.executionTimeMs);
  }

  const optTotalMs = Number(process.hrtime.bigint() - optStart) / 1e6;
  const optSorted = [...optLatencies].sort((a, b) => a - b);
  const optAvg = optLatencies.reduce((a, b) => a + b, 0) / optLatencies.length;
  const optThroughput = Math.round((poolSize * iterations) / (optTotalMs / 1000));

  // 3. Offline Quality Evaluation
  console.log('\nRunning Offline Match Quality Evaluation (Precision@K, Recall@K, NDCG@K)...');
  const quality = matchingService.evaluateMatchingQuality(candidates, 5);

  const latencyReduction = parseFloat((((naiveAvg - optAvg) / naiveAvg) * 100).toFixed(2));
  const throughputGain = parseFloat((((optThroughput - naiveThroughput) / naiveThroughput) * 100).toFixed(2));

  console.log('\n---------------- RESULTS SUMMARY ----------------');
  console.log(`Pool Size: ${poolSize} players | Test Iterations: ${iterations}`);
  console.log('\nMetric                   | Naive Baseline | Optimized Engine | Improvement');
  console.log('-------------------------|----------------|------------------|------------');
  console.log(`Average Latency          | ${naiveAvg.toFixed(3)} ms      | ${optAvg.toFixed(3)} ms        | ${latencyReduction}% faster`);
  console.log(`Median (P50) Latency     | ${calculatePercentile(naiveSorted, 50).toFixed(3)} ms      | ${calculatePercentile(optSorted, 50).toFixed(3)} ms        | ${(((calculatePercentile(naiveSorted, 50) - calculatePercentile(optSorted, 50)) / calculatePercentile(naiveSorted, 50)) * 100).toFixed(1)}%`);
  console.log(`P95 Latency              | ${calculatePercentile(naiveSorted, 95).toFixed(3)} ms      | ${calculatePercentile(optSorted, 95).toFixed(3)} ms        | ${(((calculatePercentile(naiveSorted, 95) - calculatePercentile(optSorted, 95)) / calculatePercentile(naiveSorted, 95)) * 100).toFixed(1)}%`);
  console.log(`P99 Latency              | ${calculatePercentile(naiveSorted, 99).toFixed(3)} ms      | ${calculatePercentile(optSorted, 99).toFixed(3)} ms        | ${(((calculatePercentile(naiveSorted, 99) - calculatePercentile(optSorted, 99)) / calculatePercentile(naiveSorted, 99)) * 100).toFixed(1)}%`);
  console.log(`Matching Throughput      | ${(naiveThroughput / 1000).toFixed(1)}k prof/s  | ${(optThroughput / 1000).toFixed(1)}k prof/s    | +${throughputGain}%`);

  console.log('\n--------- OFFLINE ALGORITHM QUALITY ---------');
  console.log(`Precision@5:             ${quality.precisionPercent} (${quality.precisionAtK})`);
  console.log(`Recall@5:                ${quality.recallPercent} (${quality.recallAtK})`);
  console.log(`NDCG@5:                  ${quality.ndcgScore}`);
  console.log(`Evaluated Query Count:   ${quality.evaluatedQueries}`);
  console.log('================================================================\n');

  return {
    naiveAvg,
    optAvg,
    latencyReduction,
    naiveThroughput,
    optThroughput,
    throughputGain,
    quality,
  };
}

if (require.main === module) {
  runMatchingBenchmark().catch(console.error);
}

module.exports = runMatchingBenchmark;

