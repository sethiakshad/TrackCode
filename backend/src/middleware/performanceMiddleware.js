/**
 * API Performance Instrumentation Middleware.
 * Captures request latency (P50, P95, P99, Avg), throughput (RPS),
 * payload sizes, error rates, and adds performance headers (X-Response-Time).
 */

class MetricsCollector {
  constructor() {
    this.totalRequests = 0;
    this.successfulRequests = 0;
    this.errorRequests = 0;
    this.startTime = Date.now();
    this.routeMetrics = new Map();
    this.recentLatencies = [];
    this.maxRecentLatencies = 5000;
  }

  recordRequest(method, route, statusCode, durationMs, payloadSizeBytes) {
    this.totalRequests++;
    if (statusCode >= 400) {
      this.errorRequests++;
    } else {
      this.successfulRequests++;
    }

    // Keep rolling global latencies
    this.recentLatencies.push(durationMs);
    if (this.recentLatencies.length > this.maxRecentLatencies) {
      this.recentLatencies.shift();
    }

    const key = `${method} ${route}`;
    if (!this.routeMetrics.has(key)) {
      this.routeMetrics.set(key, {
        method,
        route,
        count: 0,
        errors: 0,
        latencies: [],
        totalPayloadBytes: 0,
        minLatency: Infinity,
        maxLatency: 0,
      });
    }

    const m = this.routeMetrics.get(key);
    m.count++;
    if (statusCode >= 400) m.errors++;
    m.latencies.push(durationMs);
    if (m.latencies.length > 1000) m.latencies.shift();
    m.totalPayloadBytes += (payloadSizeBytes || 0);
    if (durationMs < m.minLatency) m.minLatency = durationMs;
    if (durationMs > m.maxLatency) m.maxLatency = durationMs;
  }

  static calculatePercentile(sortedValues, percentile) {
    if (sortedValues.length === 0) return 0;
    const index = Math.ceil((percentile / 100) * sortedValues.length) - 1;
    return sortedValues[Math.max(0, Math.min(index, sortedValues.length - 1))];
  }

  getMetricsSummary() {
    const uptimeSec = Math.max(1, (Date.now() - this.startTime) / 1000);
    const sortedGlobal = [...this.recentLatencies].sort((a, b) => a - b);
    const globalAvg = sortedGlobal.length > 0 
      ? sortedGlobal.reduce((a, b) => a + b, 0) / sortedGlobal.length 
      : 0;

    const endpoints = [];
    for (const [key, m] of this.routeMetrics.entries()) {
      const sorted = [...m.latencies].sort((a, b) => a - b);
      const avg = sorted.length > 0 ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
      const p50 = MetricsCollector.calculatePercentile(sorted, 50);
      const p95 = MetricsCollector.calculatePercentile(sorted, 95);
      const p99 = MetricsCollector.calculatePercentile(sorted, 99);
      const avgPayload = m.count > 0 ? Math.round(m.totalPayloadBytes / m.count) : 0;
      const errorRate = m.count > 0 ? parseFloat(((m.errors / m.count) * 100).toFixed(2)) : 0;

      endpoints.push({
        endpoint: key,
        requests: m.count,
        errors: m.errors,
        errorRate: `${errorRate}%`,
        avgLatencyMs: parseFloat(avg.toFixed(2)),
        p50Ms: parseFloat(p50.toFixed(2)),
        p95Ms: parseFloat(p95.toFixed(2)),
        p99Ms: parseFloat(p99.toFixed(2)),
        minMs: m.minLatency === Infinity ? 0 : parseFloat(m.minLatency.toFixed(2)),
        maxMs: parseFloat(m.maxLatency.toFixed(2)),
        avgPayloadBytes: avgPayload,
      });
    }

    return {
      uptimeSeconds: Math.round(uptimeSec),
      totalRequests: this.totalRequests,
      successfulRequests: this.successfulRequests,
      errorRequests: this.errorRequests,
      successRate: this.totalRequests > 0 
        ? `${((this.successfulRequests / this.totalRequests) * 100).toFixed(2)}%` 
        : '100%',
      errorRate: this.totalRequests > 0 
        ? `${((this.errorRequests / this.totalRequests) * 100).toFixed(2)}%` 
        : '0%',
      requestsPerSecond: parseFloat((this.totalRequests / uptimeSec).toFixed(2)),
      latency: {
        count: sortedGlobal.length,
        avgMs: parseFloat(globalAvg.toFixed(2)),
        p50Ms: parseFloat(MetricsCollector.calculatePercentile(sortedGlobal, 50).toFixed(2)),
        p95Ms: parseFloat(MetricsCollector.calculatePercentile(sortedGlobal, 95).toFixed(2)),
        p99Ms: parseFloat(MetricsCollector.calculatePercentile(sortedGlobal, 99).toFixed(2)),
      },
      endpoints: endpoints.sort((a, b) => b.requests - a.requests),
    };
  }

  reset() {
    this.totalRequests = 0;
    this.successfulRequests = 0;
    this.errorRequests = 0;
    this.startTime = Date.now();
    this.routeMetrics.clear();
    this.recentLatencies = [];
  }
}

const collector = new MetricsCollector();

const performanceMiddleware = (req, res, next) => {
  const startNano = process.hrtime.bigint();
  let responseBytes = 0;

  // Intercept write & end to track response payload size
  const originalWrite = res.write;
  const originalEnd = res.end;

  res.write = function (chunk, ...args) {
    if (chunk) {
      responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
    }
    return originalWrite.apply(res, [chunk, ...args]);
  };

  res.end = function (chunk, ...args) {
    if (chunk) {
      responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
    }
    
    const endNano = process.hrtime.bigint();
    const durationMs = Number(endNano - startNano) / 1e6;

    // Set performance headers
    res.setHeader('X-Response-Time', `${durationMs.toFixed(2)}ms`);
    res.setHeader('Server-Timing', `total;dur=${durationMs.toFixed(2)}`);

    // Normalize path (strip query and dynamic IDs to group metrics)
    const normalizedRoute = req.baseUrl 
      ? `${req.baseUrl}${req.path}` 
      : (req.route ? req.route.path : req.path);

    collector.recordRequest(req.method, normalizedRoute, res.statusCode, durationMs, responseBytes);

    return originalEnd.apply(res, [chunk, ...args]);
  };

  next();
};

module.exports = {
  performanceMiddleware,
  metricsCollector: collector,
};

