/**
 * Master Benchmark Orchestration Runner.
 * Executes all component benchmarks:
 * 1. Matching Algorithm Benchmark (1v1 Vector Cosine Similarity & Dynamic Elo)
 * 2. Personalized Recommendation Engine Benchmark (Difficulty Calibration & Topic Weakness)
 * 3. Express HTTP REST API Benchmark (Latency P50/P95/P99, RPS, Caching)
 * 
 * Aggregates all measured results into a unified summary.
 */

const runMatchingBenchmark = require('./benchmark_matching');
const runRecommendationBenchmark = require('./benchmark_recommendations');
const runApiBenchmark = require('./benchmark_api');

async function main() {
  console.log('################################################################');
  console.log('        TRACKCODE FULL SYSTEM BENCHMARK SUITE EXECUTION         ');
  console.log('################################################################\n');

  console.log('>>> [1/3] Running Vector-Based 1v1 Matching Engine Benchmark...');
  const matchResults = await runMatchingBenchmark();

  console.log('>>> [2/3] Running Personalized Recommendation Engine Benchmark...');
  const recResults = await runRecommendationBenchmark();

  console.log('>>> [3/3] Running HTTP REST API Load Benchmark...');
  await runApiBenchmark();

  console.log('################################################################');
  console.log('              ALL BENCHMARKS COMPLETED SUCCESSFULLY             ');
  console.log('################################################################');
}

main().catch((err) => {
  console.error('Benchmark suite execution failed:', err);
  process.exit(1);
});

