import crypto from 'crypto';
import { getRedisClient, getRedisKeyPrefix, pingRedis, waitForRedisClient } from '../config/redis';

export interface CacheBackendAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  incr(key: string): Promise<number>;
}

export interface CacheMetrics {
  hits: number;
  misses: number;
  sets: number;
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

export class CacheService {
  private adapterOverride: (() => CacheBackendAdapter | null) | null = null;
  private metrics: CacheMetrics = {
    hits: 0,
    misses: 0,
    sets: 0,
    invalidations: 0,
    errors: 0,
  };

  constructor(adapterOverride?: () => CacheBackendAdapter | null) {
    if (adapterOverride) {
      this.adapterOverride = adapterOverride;
    }
  }

  private getAdapter(): CacheBackendAdapter | null {
    if (this.adapterOverride) {
      return this.adapterOverride();
    }
    const client = getRedisClient();
    if (!client) return null;
    return {
      get: (key: string) => client.get(key),
      set: async (key: string, value: string, ttlSeconds: number) => {
        await client.set(key, value, 'EX', Math.max(1, Math.floor(ttlSeconds)));
      },
      incr: (key: string) => client.incr(key),
    };
  }

  private buildVersionKey(tenantScope: string, namespace: string): string {
    return `${getRedisKeyPrefix()}:v1:ver:${tenantScope}:${namespace}`;
  }

  async getNamespaceEpoch(tenantScope: string, namespace: string): Promise<string> {
    const adapter = this.getAdapter();
    if (!adapter) return '0';
    try {
      const ver = await adapter.get(this.buildVersionKey(tenantScope, namespace));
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
    return `${getRedisKeyPrefix()}:v1:biz:${tenantScope}:${namespace}:e${epoch}:${hash}`;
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

  private async getAdapterForInvalidation(): Promise<CacheBackendAdapter | null> {
    if (this.adapterOverride) {
      return this.adapterOverride();
    }
    const client = await waitForRedisClient();
    if (!client) return null;
    return {
      get: (key: string) => client.get(key),
      set: async (key: string, value: string, ttlSeconds: number) => {
        await client.set(key, value, 'EX', Math.max(1, Math.floor(ttlSeconds)));
      },
      incr: (key: string) => client.incr(key),
    };
  }

  /**
   * Atomically invalidates all cached query variants within one or more namespaces
   * for a specific tenant scope by incrementing the namespace epoch version key.
   */
  async invalidateNamespaces(tenantScope: string, namespaces: string[]): Promise<void> {
    const adapter = await this.getAdapterForInvalidation();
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
    this.metrics = { hits: 0, misses: 0, sets: 0, invalidations: 0, errors: 0 };
  }

  async getHealth() {
    const redis = await pingRedis();
    return {
      ...redis,
      metrics: this.getMetrics(),
    };
  }
}

export const cacheService = new CacheService();
