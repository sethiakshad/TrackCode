/**
 * High-performance in-memory cache with TTL, LRU eviction, and telemetry metrics.
 * Provides microsecond-level access for frequently queried analytical summaries.
 */
class MemoryCache {
  constructor(defaultTTLSeconds = 300, maxEntries = 500) {
    this.defaultTTL = defaultTTLSeconds * 1000;
    this.maxEntries = maxEntries;
    this.cache = new Map();
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      evictions: 0,
    };
  }

  get(key) {
    const entry = this.cache.get(key);
    if (!entry) {
      this.stats.misses++;
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.stats.misses++;
      return null;
    }

    // Refresh position for LRU
    this.cache.delete(key);
    this.cache.set(key, entry);
    this.stats.hits++;
    return entry.value;
  }

  set(key, value, ttlSeconds) {
    const ttl = (ttlSeconds !== undefined ? ttlSeconds : this.defaultTTL / 1000) * 1000;
    
    // Evict oldest if exceeding max entries
    if (this.cache.size >= this.maxEntries && !this.cache.has(key)) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
      this.stats.evictions++;
    }

    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttl,
      createdAt: Date.now(),
    });
    this.stats.sets++;
  }

  del(key) {
    return this.cache.delete(key);
  }

  delPrefix(prefix) {
    let count = 0;
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
        count++;
      }
    }
    return count;
  }

  flush() {
    const count = this.cache.size;
    this.cache.clear();
    return count;
  }

  getStats() {
    const totalRequests = this.stats.hits + this.stats.misses;
    const hitRate = totalRequests > 0 
      ? parseFloat(((this.stats.hits / totalRequests) * 100).toFixed(2)) 
      : 0;

    return {
      size: this.cache.size,
      maxEntries: this.maxEntries,
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate: `${hitRate}%`,
      hitRateRatio: totalRequests > 0 ? this.stats.hits / totalRequests : 0,
      sets: this.stats.sets,
      evictions: this.stats.evictions,
    };
  }

  resetStats() {
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      evictions: 0,
    };
  }
}

// Global cache instances for specific domains
const analyticsCache = new MemoryCache(180, 200);   // 3 min TTL for topic mastery / analytics
const dashboardCache = new MemoryCache(120, 200);   // 2 min TTL for dashboard summaries
const leaderboardCache = new MemoryCache(60, 50);   // 1 min TTL for friends leaderboard

module.exports = {
  MemoryCache,
  analyticsCache,
  dashboardCache,
  leaderboardCache,
};

