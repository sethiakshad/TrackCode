const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { MemoryCache } = require('../backend/src/utils/cache');

describe('Analytics & In-Memory Cache Tests', () => {
  it('MemoryCache should store, retrieve, and honor TTL expirations', async () => {
    const cache = new MemoryCache(1, 10); // 1 second TTL
    cache.set('key1', { value: 42 }, 1); // 1s TTL

    const item = cache.get('key1');
    assert.deepEqual(item, { value: 42 }, 'Item must be retrieved from cache');

    // Wait 1.1s for expiration
    await new Promise(resolve => setTimeout(resolve, 1100));

    const expiredItem = cache.get('key1');
    assert.equal(expiredItem, null, 'Expired item must return null');
  });

  it('MemoryCache should track hits, misses, and hit rate correctly', () => {
    const cache = new MemoryCache(60, 10);
    cache.set('k1', 'v1');
    cache.set('k2', 'v2');

    cache.get('k1'); // hit
    cache.get('k2'); // hit
    cache.get('k3'); // miss

    const stats = cache.getStats();
    assert.equal(stats.hits, 2);
    assert.equal(stats.misses, 1);
    assert.equal(stats.hitRate, '66.67%');
  });

  it('MemoryCache should evict oldest entry when exceeding maxEntries', () => {
    const cache = new MemoryCache(60, 2); // max 2 entries
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3); // evicts 'a'

    assert.equal(cache.get('a'), null, 'Oldest entry must be evicted');
    assert.equal(cache.get('b'), 2);
    assert.equal(cache.get('c'), 3);
  });

  it('Streak computation algorithm should handle contiguous UTC dates without timezone shifts', () => {
    const activeDates = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05', '2026-10-06'];

    let tempStreak = 1;
    let longestStreak = 1;

    for (let i = 1; i < activeDates.length; i++) {
      const prev = new Date(activeDates[i - 1] + 'T00:00:00Z');
      const curr = new Date(activeDates[i] + 'T00:00:00Z');
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        tempStreak++;
        longestStreak = Math.max(longestStreak, tempStreak);
      } else {
        tempStreak = 1;
      }
    }

    assert.equal(longestStreak, 3, 'Longest streak must be 3 (Oct 1 to Oct 3)');
  });
});

