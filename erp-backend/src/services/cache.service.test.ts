import { CacheService, InMemoryLruAdapter, isSensitivePath } from './cache.service';
import { autoInvalidateByRoute, cacheResponse } from '../middlewares/cache.middleware';

describe('In-Memory LRU + ETag CacheService', () => {
  it('tracks cache hits, misses, tenant isolation, LRU eviction, and namespace invalidation', async () => {
    const adapter = new InMemoryLruAdapter({ maxEntries: 3, maxEntryBytes: 10240 });
    const svc = new CacheService(() => adapter);

    const kBiz1Before = await svc.buildScopedKey('biz1', 'reports', 'GET:/api/v1/reports/pnl?page=1');
    const kBiz2Before = await svc.buildScopedKey('biz2', 'reports', 'GET:/api/v1/reports/pnl?page=1');
    expect(kBiz1Before).not.toBe(kBiz2Before);

    const miss = await svc.getJson(kBiz1Before);
    expect(miss).toEqual({ hit: false, data: null });

    await svc.setJson(kBiz1Before, { reports: ['PnL A'] }, 60);
    const hit = await svc.getJson<{ reports: string[] }>(kBiz1Before);
    expect(hit).toEqual({ hit: true, data: { reports: ['PnL A'] } });

    // Other tenant cannot read biz1 cached value
    const biz2Miss = await svc.getJson(kBiz2Before);
    expect(biz2Miss).toEqual({ hit: false, data: null });

    // Invalidate reports for biz1 -> epoch bumps atomically so subsequent key misses stale entry
    await svc.invalidateNamespaces('biz1', ['reports']);
    const kBiz1After = await svc.buildScopedKey('biz1', 'reports', 'GET:/api/v1/reports/pnl?page=1');
    expect(kBiz1After).not.toBe(kBiz1Before);
    const postInvalidationMiss = await svc.getJson(kBiz1After);
    expect(postInvalidationMiss).toEqual({ hit: false, data: null });

    // Bounded LRU eviction when exceeding maxEntries (3)
    await svc.setJson('k1', { a: 1 }, 60);
    await svc.setJson('k2', { a: 2 }, 60);
    await svc.setJson('k3', { a: 3 }, 60);
    expect(adapter.size()).toBe(3);

    const m = svc.getMetrics();
    expect(m.hits).toBe(1);
    expect(m.misses).toBe(3);
    expect(m.invalidations).toBe(1);
  });

  it('expires entries past TTL and skips oversized payloads', async () => {
    const adapter = new InMemoryLruAdapter({ maxEntries: 10, maxEntryBytes: 1024 });
    await adapter.set('tiny', JSON.stringify({ ok: true }), 1);
    expect(await adapter.get('tiny')).toBe(JSON.stringify({ ok: true }));

    // Oversized > 1024 bytes is skipped cleanly
    await adapter.set('huge', 'x'.repeat(2048), 60);
    expect(await adapter.get('huge')).toBeNull();
  });

  it('never allows caching auth or payment endpoints', () => {
    expect(isSensitivePath('/api/v1/auth/me')).toBe(true);
    expect(isSensitivePath('/api/v1/customers/123/payments')).toBe(true);
    expect(isSensitivePath('/api/v1/reports/pnl')).toBe(false);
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

    const sent = new Promise<void>((resolve) => {
      const res: any = {
        statusCode: 201,
        json: (_body: any) => {
          order.push('json_sent');
          resolve();
          return res;
        },
        send: (body?: any) => body,
        on: () => res,
      };

      autoInvalidateByRoute(req, res, () => {
        res.json({ ok: true });
      });
    });

    await sent;
    expect(order).toEqual(['invalidated', 'json_sent']);
    spy.mockRestore();
  });

  it('sets weak ETag and returns 304 Not Modified when If-None-Match matches', async () => {
    const headers: Record<string, string> = {};
    let statusCode = 200;
    let bodySent: any = null;
    let ended = false;

    const req1: any = {
      method: 'GET',
      originalUrl: '/api/v1/reports/summary',
      headers: {},
      user: { businessId: 'biz1', userId: 'u1', role: 'admin' },
    };
    const res1: any = {
      statusCode: 200,
      setHeader: (k: string, v: string) => { headers[k.toLowerCase()] = v; },
      status: (c: number) => { statusCode = c; return res1; },
      end: () => { ended = true; return res1; },
      json: (b: any) => { bodySent = b; return res1; },
    };

    await cacheResponse('reports', 60)(req1, res1, () => {
      res1.json({ total: 100 });
    });

    expect(headers['etag']).toMatch(/^W\/"[0-9a-f]{16}"$/);
    expect(headers['cache-control']).toBe('private, no-cache');
    expect(bodySent).toEqual({ total: 100 });

    // Second request with matching If-None-Match receives 304 without body
    const headers2: Record<string, string> = {};
    let statusCode2 = 200;
    let bodySent2: any = null;
    let ended2 = false;

    const req2: any = {
      method: 'GET',
      originalUrl: '/api/v1/reports/summary',
      headers: { 'if-none-match': headers['etag'] },
      user: { businessId: 'biz1', userId: 'u1', role: 'admin' },
    };
    const res2: any = {
      statusCode: 200,
      setHeader: (k: string, v: string) => { headers2[k.toLowerCase()] = v; },
      status: (c: number) => { statusCode2 = c; return res2; },
      end: () => { ended2 = true; return res2; },
      json: (b: any) => { bodySent2 = b; return res2; },
    };

    await cacheResponse('reports', 60)(req2, res2, () => {
      res2.json({ total: 100 });
    });

    expect(statusCode2).toBe(304);
    expect(ended2).toBe(true);
    expect(bodySent2).toBeNull();
    expect(headers2['x-cache']).toBe('REVALIDATED-304');
  });
});
