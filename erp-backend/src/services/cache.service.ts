import crypto from 'crypto';

export interface CacheBackendAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  incr(key: string): Promise<number>;
}

export interface CacheMetrics {
  hits: number;
  misses: number;
  sets: number;
  evictions: number;
  invalidations: number;
  errors: number;
}

const SENSITIVE_PATH_PATTERNS = [
  /\/auth(\/|$)/i,
  /\/payments?(\/|$)/i,
  /\/adjustments?(\/|$)/i,
  /\/export(\/|$)/i,
];

export function isSensitivePath(url: string): boolean {
  const pathOnly = String(url || '').split('?')[0];
  return SENSITIVE_PATH_PATTERNS.some((rx) => rx.test(pathOnly));
}

function getCacheKeyPrefix(): string {
  return (process.env.MEMORY_CACHE_KEY_PREFIX || 'bizerp').trim() || 'bizerp';
}

export function isMemoryCacheEnabled(): boolean {
  if (process.env.CACHE_ENABLED === 'false' || process.env.MEMORY_CACHE_ENABLED === 'false') {
    return false;
  }
  if (process.env.NODE_ENV === 'test') {
    return false;
  }
  // In ephemeral multi-instance serverless environments (e.g. Vercel), cross-lambda memory cannot share
  // invalidations; require explicit MEMORY_CACHE_ENABLED=true while keeping HTTP ETag caching active.
  if (process.env.VERCEL === '1' && process.env.MEMORY_CACHE_ENABLED !== 'true') {
    return false;
  }
  return true;
}

/**
 * Bounded in-process LRU + TTL cache adapter (zero external Redis dependency).
 */
export class InMemoryLruAdapter implements CacheBackendAdapter {
  private readonly store = new Map<string, { value: string; expiresAt: number }>();
  private readonly counters = new Map<string, number>();
  private readonly maxEntries: number;
  private readonly maxEntryBytes: number;
  private onEvict?: () => void;

  constructor(options?: { maxEntries?: number; maxEntryBytes?: number; onEvict?: () => void }) {
    this.maxEntries = Math.max(
      1,
      options?.maxEntries ?? (parseInt(process.env.MEMORY_CACHE_MAX_ENTRIES || '500', 10) || 500)
    );
    this.maxEntryBytes = Math.max(
      128,
      options?.maxEntryBytes ?? (parseInt(process.env.MEMORY_CACHE_MAX_ENTRY_BYTES || '524288', 10) || 524288)
    );
    this.onEvict = options?.onEvict;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    // Promote to most-recently-used
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (Buffer.byteLength(value, 'utf8') > this.maxEntryBytes) {
      return;
    }
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
        this.onEvict?.();
      }
    }
    const safeTtlMs = Math.max(1, Math.floor(ttlSeconds)) * 1000;
    this.store.set(key, { value, expiresAt: Date.now() + safeTtlMs });
  }

  async incr(key: string): Promise<number> {
    const next = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, next);
    return next;
  }

  async getCounter(key: string): Promise<string | null> {
    return this.counters.has(key) ? String(this.counters.get(key)) : null;
  }

  size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
    this.counters.clear();
  }
}

export class CacheService {
  private adapterOverride: (() => CacheBackendAdapter | null) | null = null;
  private readonly defaultAdapter: InMemoryLruAdapter;
  private metrics: CacheMetrics = {
    hits: 0,
    misses: 0,
    sets: 0,
    evictions: 0,
    invalidations: 0,
    errors: 0,
  };

  constructor(adapterOverride?: () => CacheBackendAdapter | null) {
    this.defaultAdapter = new InMemoryLruAdapter({
      onEvict: () => {
        this.metrics.evictions += 1;
      },
    });
    if (adapterOverride) {
      this.adapterOverride = adapterOverride;
    }
  }

  private getAdapter(): CacheBackendAdapter | null {
    if (this.adapterOverride) {
      return this.adapterOverride();
    }
    return isMemoryCacheEnabled() ? this.defaultAdapter : null;
  }

  private buildVersionKey(tenantScope: string, namespace: string): string {
    return `${getCacheKeyPrefix()}:v1:ver:${tenantScope}:${namespace}`;
  }

  async getNamespaceEpoch(tenantScope: string, namespace: string): Promise<string> {
    const adapter = this.getAdapter();
    if (!adapter) return '0';
    try {
      const ver = adapter instanceof InMemoryLruAdapter
        ? await adapter.getCounter(this.buildVersionKey(tenantScope, namespace))
        : await adapter.get(this.buildVersionKey(tenantScope, namespace));
      return ver || '0';
    } catch {
      this.metrics.errors += 1;
      return '0';
    }
  }

  async buildScopedKey(
    tenantScope: string,
    namespace: string,
    rawDescriptor: string
  ): Promise<string> {
    const epoch = await this.getNamespaceEpoch(tenantScope, namespace);
    const hash = crypto.createHash('sha256').update(rawDescriptor).digest('hex').slice(0, 24);
    return `${getCacheKeyPrefix()}:v1:biz:${tenantScope}:${namespace}:e${epoch}:${hash}`;
  }

  async getJson<T = unknown>(key: string): Promise<{ hit: boolean; data: T | null }> {
    const adapter = this.getAdapter();
    if (!adapter) {
      this.metrics.misses += 1;
      return { hit: false, data: null };
    }
    try {
      const raw = await adapter.get(key);
      if (!raw) {
        this.metrics.misses += 1;
        return { hit: false, data: null };
      }
      this.metrics.hits += 1;
      return { hit: true, data: JSON.parse(raw) as T };
    } catch {
      this.metrics.errors += 1;
      return { hit: false, data: null };
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
    const adapter = this.getAdapter();
    if (!adapter) return false;
    try {
      const serialized = JSON.stringify(value);
      await adapter.set(key, serialized, ttlSeconds);
      this.metrics.sets += 1;
      return true;
    } catch {
      this.metrics.errors += 1;
      return false;
    }
  }

  /**
   * Atomically invalidates all cached query variants within one or more namespaces
   * for a specific tenant scope by incrementing the namespace epoch version key.
   */
  async invalidateNamespaces(tenantScope: string, namespaces: string[]): Promise<void> {
    const adapter = this.getAdapter();
    if (!adapter || !tenantScope || !namespaces.length) return;
    const unique = Array.from(new Set(namespaces));
    await Promise.all(
      unique.map(async (ns) => {
        try {
          await adapter.incr(this.buildVersionKey(tenantScope, ns));
          this.metrics.invalidations += 1;
        } catch {
          this.metrics.errors += 1;
        }
      })
    );
  }

  getMetrics(): CacheMetrics {
    return { ...this.metrics };
  }

  resetMetrics(): void {
    this.metrics = { hits: 0, misses: 0, sets: 0, evictions: 0, invalidations: 0, errors: 0 };
  }

  clearAll(): void {
    this.defaultAdapter.clear();
  }

  getHealth() {
    const enabled = isMemoryCacheEnabled();
    return {
      backend: 'memory-lru+etag',
      enabled,
      status: enabled ? 'ready' : 'etag-only',
      entries: this.defaultAdapter.size(),
      metrics: this.getMetrics(),
    };
  }
}

export const cacheService = new CacheService();
