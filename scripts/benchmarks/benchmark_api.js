/**
 * Benchmark Script: TrackCode HTTP REST API Endpoints
 * 
 * Measures:
 * 1. Average, P50, P95, and P99 latency.
 * 2. Requests Per Second (RPS) under concurrent load.
 * 3. Error rate & Success percentage.
 * 4. Average response payload sizes.
 * 5. Before vs. After in-memory caching comparison.
 */

const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../backend/.env') });

const app = require('../../backend/src/app');
const authService = require('../../backend/src/services/authService');
const { analyticsCache, dashboardCache, leaderboardCache } = require('../../backend/src/utils/cache');
const { metricsCollector } = require('../../backend/src/middleware/performanceMiddleware');

// Real user in database (Akshad)
const TEST_USER_ID = '5db32d9d-aead-47c0-b687-e1ec5173e346';
const token = authService.generateAccessToken({ userId: TEST_USER_ID });

function calculatePercentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

function makeRequest(port, method, reqPath, headers = {}, body = null) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const options = {
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...headers,
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      let bytes = 0;
      res.on('data', (chunk) => {
        data += chunk;
        bytes += chunk.length;
      });
      res.on('end', () => {
        const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
        resolve({
          statusCode: res.statusCode,
          durationMs,
          bytes,
          data,
          responseTimeHeader: res.headers['x-response-time'],
        });
      });
    });

    req.on('error', (err) => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      resolve({
        statusCode: 500,
        durationMs,
        bytes: 0,
        error: err.message,
      });
    });

    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runApiBenchmark() {
  console.log('================================================================');
  console.log('              TRACKCODE API PERFORMANCE BENCHMARK               ');
  console.log('================================================================');

  const PORT = 5098;
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
  console.log(`Ephemeral benchmark server listening on http://127.0.0.1:${PORT}`);

  try {
    const endpointsToTest = [
      { name: 'Health Check', path: '/health', method: 'GET', iterations: 200 },
      { name: 'Performance Metrics', path: '/api/v1/metrics', method: 'GET', iterations: 100 },
      { name: 'Matching: Player Vector', path: '/api/v1/matching/profile', method: 'GET', iterations: 100 },
      { name: 'Analytics: Topic Mastery (Cached)', path: '/api/v1/analytics/topic-mastery', method: 'GET', iterations: 150 },
      { name: 'Dashboard: Summary (Cached)', path: '/api/v1/dashboard/summary', method: 'GET', iterations: 150 },
      { name: 'Analytics: Canonical Summary', path: '/api/v1/analytics/summary', method: 'GET', iterations: 100 },
    ];

    const results = [];

    // Pre-seed cache by hitting endpoints once
    await makeRequest(PORT, 'GET', '/api/v1/analytics/topic-mastery');
    await makeRequest(PORT, 'GET', '/api/v1/dashboard/summary');
    await makeRequest(PORT, 'GET', '/api/v1/analytics/summary');

    for (const ep of endpointsToTest) {
      process.stdout.write(`Benchmarking ${ep.name} (${ep.iterations} reqs)... `);
      const latencies = [];
      let successCount = 0;
      let errorCount = 0;
      let totalBytes = 0;

      const batchStart = process.hrtime.bigint();

      // Run concurrent batches of 10 requests
      const batchSize = 10;
      for (let i = 0; i < ep.iterations; i += batchSize) {
        const batch = [];
        const currentBatchSize = Math.min(batchSize, ep.iterations - i);
        for (let j = 0; j < currentBatchSize; j++) {
          batch.push(makeRequest(PORT, ep.method, ep.path));
        }
        const batchResults = await Promise.all(batch);
        batchResults.forEach(r => {
          latencies.push(r.durationMs);
          totalBytes += r.bytes;
          if (r.statusCode >= 200 && r.statusCode < 400) {
            successCount++;
          } else {
            errorCount++;
          }
        });
      }

      const totalBatchMs = Number(process.hrtime.bigint() - batchStart) / 1e6;
      const sorted = [...latencies].sort((a, b) => a - b);
      const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
      const rps = Math.round(ep.iterations / (totalBatchMs / 1000));
      const avgPayload = Math.round(totalBytes / ep.iterations);

      results.push({
        name: ep.name,
        requests: ep.iterations,
        successRate: `${((successCount / ep.iterations) * 100).toFixed(1)}%`,
        avgMs: avg,
        p50Ms: calculatePercentile(sorted, 50),
        p95Ms: calculatePercentile(sorted, 95),
        p99Ms: calculatePercentile(sorted, 99),
        rps,
        avgPayload,
      });

      console.log(`Done (P50: ${calculatePercentile(sorted, 50).toFixed(2)}ms | RPS: ${rps})`);
    }

    // 2. Cold vs Warm Caching Comparison for Topic Mastery & Summary
    console.log('\nMeasuring Cold (Uncached DB fetch) vs. Warm (In-Memory Cache)...');
    
    // Invalidate cache
    analyticsCache.flush();
    dashboardCache.flush();

    // Cold request
    const coldStart = process.hrtime.bigint();
    const coldRes = await makeRequest(PORT, 'GET', '/api/v1/analytics/topic-mastery');
    const coldMs = Number(process.hrtime.bigint() - coldStart) / 1e6;

    // Warm requests (100 hits)
    const warmLatencies = [];
    for (let i = 0; i < 100; i++) {
      const w = await makeRequest(PORT, 'GET', '/api/v1/analytics/topic-mastery');
      warmLatencies.push(w.durationMs);
    }
    const warmAvg = warmLatencies.reduce((a, b) => a + b, 0) / warmLatencies.length;
    const cacheImprovement = (((coldMs - warmAvg) / coldMs) * 100).toFixed(1);

    console.log('\n---------------- API PERFORMANCE TABLE ----------------');
    console.log('Endpoint                         | Req Count | P50 (ms) | P95 (ms) | P99 (ms) | Avg (ms) | RPS   | Success % | Avg Payload');
    console.log('---------------------------------|-----------|----------|----------|----------|----------|-------|-----------|------------');
    results.forEach(r => {
      const nameCol = r.name.padEnd(32);
      const reqCol = String(r.requests).padEnd(9);
      const p50Col = r.p50Ms.toFixed(2).padStart(8);
      const p95Col = r.p95Ms.toFixed(2).padStart(8);
      const p99Col = r.p99Ms.toFixed(2).padStart(8);
      const avgCol = r.avgMs.toFixed(2).padStart(8);
      const rpsCol = String(r.rps).padStart(5);
      const succCol = r.successRate.padStart(9);
      const byteCol = `${r.avgPayload} B`.padStart(11);
      console.log(`${nameCol} | ${reqCol} | ${p50Col} | ${p95Col} | ${p99Col} | ${avgCol} | ${rpsCol} | ${succCol} | ${byteCol}`);
    });

    console.log('\n--------- CACHE ACCELERATION IMPACT ---------');
    console.log(`Cold DB Fetch Latency:    ${coldMs.toFixed(2)} ms`);
    console.log(`Warm Cached Latency:      ${warmAvg.toFixed(2)} ms`);
    console.log(`Latency Reduction:        ${cacheImprovement}% faster`);
    console.log(`Analytics Cache Hit Rate: ${analyticsCache.getStats().hitRate}`);
    console.log('================================================================\n');

  } finally {
    server.close();
  }
}

if (require.main === module) {
  runApiBenchmark().catch(console.error);
}

module.exports = runApiBenchmark;

