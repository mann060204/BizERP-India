import { CacheBackendAdapter, CacheService, isSensitivePath } from './cache.service';
import { autoInvalidateByRoute } from '../middlewares/cache.middleware';

class InMemoryRedisMock implements CacheBackendAdapter {
  public store = new Map<string, { value: string; expiresAt: number }>();
  public counters = new Map<string, number>();
  public failAll = false;

  async get(key: string): Promise<string | null> {
    if (this.failAll) throw new Error('ECONNREFUSED');
    if (this.counters.has(key)) return String(this.counters.get(key));
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (this.failAll) throw new Error('ECONNREFUSED');
    this.store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async incr(key: string): Promise<number> {
    if (this.failAll) throw new Error('ECONNREFUSED');
    const next = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, next);
    return next;
  }
}

describe('Redis CacheService', () => {
  it('tracks cache hits, misses, tenant isolation, and namespace invalidation', async () => {
    const mock = new InMemoryRedisMock();
    const svc = new CacheService(() => mock);

    const kBiz1Before = await svc.buildScopedKey('biz1', 'products', 'GET:/api/v1/products?page=1');
    const kBiz2Before = await svc.buildScopedKey('biz2', 'products', 'GET:/api/v1/products?page=1');
    expect(kBiz1Before).not.toBe(kBiz2Before);

    const miss = await svc.getJson(kBiz1Before);
    expect(miss).toEqual({ hit: false, data: null });

    await svc.setJson(kBiz1Before, { products: ['Fabric A'] }, 60);
    const hit = await svc.getJson<{ products: string[] }>(kBiz1Before);
    expect(hit).toEqual({ hit: true, data: { products: ['Fabric A'] } });

    // Other tenant cannot read biz1 cached value
    const biz2Miss = await svc.getJson(kBiz2Before);
    expect(biz2Miss).toEqual({ hit: false, data: null });

    // Invalidate products for biz1 -> epoch bumps atomically so subsequent key misses stale entry
    await svc.invalidateNamespaces('biz1', ['products']);
    const kBiz1After = await svc.buildScopedKey('biz1', 'products', 'GET:/api/v1/products?page=1');
    expect(kBiz1After).not.toBe(kBiz1Before);
    const postInvalidationMiss = await svc.getJson(kBiz1After);
    expect(postInvalidationMiss).toEqual({ hit: false, data: null });

    const m = svc.getMetrics();
    expect(m.hits).toBe(1);
    expect(m.misses).toBe(3);
    expect(m.invalidations).toBe(1);
  });

  it('degrades gracefully when Redis connection fails or is unavailable', async () => {
    const mock = new InMemoryRedisMock();
    mock.failAll = true;
    const svc = new CacheService(() => mock);

    const key = await svc.buildScopedKey('biz1', 'reports', 'GET:/api/v1/reports/pnl');
    expect(await svc.setJson(key, { profit: 100 }, 60)).toBe(false);
    expect(await svc.getJson(key)).toEqual({ hit: false, data: null });
    await expect(svc.invalidateNamespaces('biz1', ['reports'])).resolves.toBeUndefined();
    expect(svc.getMetrics().errors).toBeGreaterThan(0);

    const disabledSvc = new CacheService(() => null);
    expect(await disabledSvc.getJson('any')).toEqual({ hit: false, data: null });
    expect(await disabledSvc.setJson('any', {}, 10)).toBe(false);
  });

  it('never allows caching auth or payment endpoints', () => {
    expect(isSensitivePath('/api/v1/auth/me')).toBe(true);
    expect(isSensitivePath('/api/v1/customers/123/payments')).toBe(true);
    expect(isSensitivePath('/api/v1/products')).toBe(false);
  });

  it('awaits namespace invalidation before sending 2xx mutation JSON response', async () => {
    const order: string[] = [];
    const { cacheService } = require('./cache.service');
    const spy = jest.spyOn(cacheService, 'invalidateNamespaces').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 15));
      order.push('invalidated');
    });

    const req: any = {
      method: 'POST',
      originalUrl: '/api/v1/invoices',
      user: { businessId: 'biz1', userId: 'u1', role: 'admin' },
    };

    const listeners: Record<string, Function[]> = {};
    const sent = new Promise<void>((resolve) => {
      const res: any = {
        statusCode: 201,
        json: (_body: any) => {
          order.push('json_sent');
          resolve();
          return res;
        },
        send: (body?: any) => body,
        on: (ev: string, fn: Function) => {
          listeners[ev] = listeners[ev] || [];
          listeners[ev].push(fn);
        },
      };

      autoInvalidateByRoute(req, res, () => {
        res.json({ ok: true });
      });
    });

    await sent;
    expect(order).toEqual(['invalidated', 'json_sent']);
    spy.mockRestore();
  });
});
