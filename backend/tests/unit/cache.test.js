const { MemoryCache } = require('../../src/utils/cache');

describe('Unit Tests: MemoryCache (TTL, LRU Eviction & Telemetry)', () => {
  let cache;

  beforeEach(() => {
    // 2-second default TTL, max 3 entries for testing LRU
    cache = new MemoryCache(2, 3);
  });

  describe('Basic Cache Operations', () => {
    test('should return null and increment misses on cold key', () => {
      const val = cache.get('nonexistent');
      expect(val).toBeNull();
      const stats = cache.getStats();
      expect(stats.misses).toBe(1);
      expect(stats.hits).toBe(0);
      expect(stats.hitRate).toBe('0%');
    });

    test('should store and retrieve values correctly (cache hit)', () => {
      cache.set('user:101', { name: 'Alice', rank: 1450 });
      const statsAfterSet = cache.getStats();
      expect(statsAfterSet.sets).toBe(1);

      const retrieved = cache.get('user:101');
      expect(retrieved).toEqual({ name: 'Alice', rank: 1450 });

      const statsAfterHit = cache.getStats();
      expect(statsAfterHit.hits).toBe(1);
      expect(statsAfterHit.misses).toBe(0);
      expect(statsAfterHit.hitRate).toBe('100%');
      expect(statsAfterHit.hitRateRatio).toBe(1.0);
    });

    test('should delete an individual key via del()', () => {
      cache.set('key1', 'alpha');
      expect(cache.get('key1')).toBe('alpha');

      const deleted = cache.del('key1');
      expect(deleted).toBe(true);
      expect(cache.get('key1')).toBeNull();
    });

    test('should delete keys matching prefix via delPrefix()', () => {
      const prefixCache = new MemoryCache(10, 20);
      prefixCache.set('analytics:summary:1', { solved: 50 });
      prefixCache.set('analytics:summary:2', { solved: 80 });
      prefixCache.set('analytics:mastery:1', { topics: [] });
      prefixCache.set('dashboard:1', { streak: 5 });

      const deletedCount = prefixCache.delPrefix('analytics:summary');
      expect(deletedCount).toBe(2);

      expect(prefixCache.get('analytics:summary:1')).toBeNull();
      expect(prefixCache.get('analytics:summary:2')).toBeNull();
      expect(prefixCache.get('analytics:mastery:1')).not.toBeNull();
      expect(prefixCache.get('dashboard:1')).not.toBeNull();
    });

    test('should completely flush all entries via flush()', () => {
      cache.set('k1', 1);
      cache.set('k2', 2);
      expect(cache.getStats().size).toBe(2);

      const flushed = cache.flush();
      expect(flushed).toBe(2);
      expect(cache.getStats().size).toBe(0);
      expect(cache.get('k1')).toBeNull();
    });
  });

  describe('TTL Expiration', () => {
    test('should expire items after specified TTL', async () => {
      // Set key with 50ms TTL
      cache.set('short_lived', 'ephemeral', 0.05);

      // Immediate read is a hit
      expect(cache.get('short_lived')).toBe('ephemeral');

      // Wait 70ms for expiration
      await new Promise(resolve => setTimeout(resolve, 70));

      // After expiration, read returns null and deletes expired entry
      expect(cache.get('short_lived')).toBeNull();
      expect(cache.getStats().misses).toBe(1);
    });

    test('should use custom TTL per item when provided', async () => {
      cache.set('fast_expire', 'fast', 0.04);
      cache.set('slow_expire', 'slow', 1.0);

      await new Promise(resolve => setTimeout(resolve, 60));

      expect(cache.get('fast_expire')).toBeNull();
      expect(cache.get('slow_expire')).toBe('slow');
    });
  });

  describe('LRU Eviction Policy', () => {
    test('should evict least-recently-used item when capacity is exceeded', () => {
      // Max capacity is 3
      cache.set('item1', 'A');
      cache.set('item2', 'B');
      cache.set('item3', 'C');

      expect(cache.getStats().size).toBe(3);
      expect(cache.getStats().evictions).toBe(0);

      // Access item1, making item2 the least recently used
      cache.get('item1');

      // Add 4th item -> should evict item2
      cache.set('item4', 'D');

      expect(cache.getStats().size).toBe(3);
      expect(cache.getStats().evictions).toBe(1);

      expect(cache.get('item1')).toBe('A'); // Still present
      expect(cache.get('item2')).toBeNull(); // Evicted!
      expect(cache.get('item3')).toBe('C'); // Still present
      expect(cache.get('item4')).toBe('D'); // Newly added
    });

    test('updating existing key should not trigger eviction', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      // Update existing key 'a'
      cache.set('a', 99);

      expect(cache.getStats().size).toBe(3);
      expect(cache.getStats().evictions).toBe(0);
      expect(cache.get('a')).toBe(99);
    });
  });

  describe('Telemetry & Stats Calculation', () => {
    test('should accurately calculate hit rate percentage and reset stats', () => {
      cache.set('k', 'v');

      cache.get('k'); // Hit 1
      cache.get('k'); // Hit 2
      cache.get('k'); // Hit 3
      cache.get('miss1'); // Miss 1

      // 3 hits / 4 total = 75.00%
      const stats = cache.getStats();
      expect(stats.hits).toBe(3);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe('75%');
      expect(stats.hitRateRatio).toBe(0.75);

      cache.resetStats();
      const reset = cache.getStats();
      expect(reset.hits).toBe(0);
      expect(reset.misses).toBe(0);
      expect(reset.hitRate).toBe('0%');
      expect(reset.hitRateRatio).toBe(0);
    });
  });
});
