import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import { AuthRequest } from './auth.middleware';
import { cacheService, isSensitivePath } from '../services/cache.service';

export const CACHE_TTL = {
  BUSINESS: 300,
  PRODUCTS: 120,
  CUSTOMERS: 120,
  SUPPLIERS: 120,
  MASTERS: 180,
  INVENTORY: 60,
  ACCOUNTS: 60,
  INVOICES: 45,
  PURCHASES: 45,
  REPORTS: 90,
  REMINDERS: 45,
} as const;

function resolveTenantScope(req: AuthRequest, scope: 'business' | 'user' = 'business'): string | null {
  if (!req.user?.businessId) return null;
  if (scope === 'user') {
    return `${req.user.businessId}:u:${req.user.userId}`;
  }
  return String(req.user.businessId);
}

function buildWeakEtag(payload: unknown): string {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const digest = crypto.createHash('sha256').update(serialized || '').digest('hex').slice(0, 16);
  return `W/"${digest}"`;
}

function sendWithConditionalEtag(
  req: AuthRequest,
  res: Response,
  origJson: (body: any) => Response,
  body: any
): Response {
  const etag = buildWeakEtag(body);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
  if (ifNoneMatch && ifNoneMatch === etag) {
    res.setHeader('X-Cache', 'REVALIDATED-304');
    return res.status(304).end();
  }
  return origJson(body);
}

/**
 * Caches successful JSON GET responses per business/user namespace using in-memory LRU + TTL
 * and HTTP conditional ETag revalidation (304 Not Modified).
 */
export function cacheResponse(
  namespace: string,
  ttlSeconds: number,
  options?: { scope?: 'business' | 'user' }
) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (isSensitivePath(req.originalUrl) || String(req.headers['cache-control'] || '').includes('no-cache')) {
      res.setHeader('X-Cache', 'BYPASS');
      next();
      return;
    }

    const tenantScope = resolveTenantScope(req, options?.scope);
    if (!tenantScope) {
      res.setHeader('X-Cache', 'BYPASS');
      next();
      return;
    }

    const origJson = res.json.bind(res);
    const cacheKey = await cacheService.buildScopedKey(tenantScope, namespace, `${req.method}:${req.originalUrl}`);
    const cached = await cacheService.getJson(cacheKey);
    if (cached.hit && cached.data !== null) {
      res.setHeader('X-Cache', 'HIT');
      res.status(200);
      sendWithConditionalEtag(req, res, origJson, cached.data);
      return;
    }

    res.setHeader('X-Cache', 'MISS');
    res.json = ((body: any) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void cacheService.setJson(cacheKey, body, ttlSeconds);
        return sendWithConditionalEtag(req, res, origJson, body);
      }
      return origJson(body);
    }) as any;

    next();
  };
}

/**
 * Prevents proxy, CDN, browser, or in-memory caching on live stock and batch endpoints
 * so inventory deductions are always visible immediately on the first query.
 */
export function noStoreStockCache(_req: AuthRequest, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Cache', 'BYPASS-LIVE-STOCK');
  next();
}

function attachPreResponseInvalidation(res: Response, tenantScope: string, namespaces: string[]): void {
  let started = false;
  const runInvalidation = async () => {
    if (started || res.statusCode < 200 || res.statusCode >= 300 || !tenantScope || !namespaces.length) {
      return;
    }
    started = true;
    try {
      await cacheService.invalidateNamespaces(tenantScope, namespaces);
    } catch {
      // Fall back silently; MongoDB remains authoritative
    }
  };

  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    if (!started && res.statusCode >= 200 && res.statusCode < 300) {
      void runInvalidation().finally(() => origJson(body));
      return res;
    }
    return origJson(body);
  }) as any;

  const origSend = res.send.bind(res);
  res.send = ((body?: any) => {
    if (!started && res.statusCode >= 200 && res.statusCode < 300) {
      void runInvalidation().finally(() => origSend(body));
      return res;
    }
    return origSend(body);
  }) as any;

  res.on('finish', () => {
    if (!started && res.statusCode >= 200 && res.statusCode < 300) {
      void runInvalidation();
    }
  });
}

/**
 * Invalidates one or more cached namespaces automatically before sending a successful mutation response (2xx).
 */
export function invalidateOnMutation(
  namespaces: string[],
  options?: { scope?: 'business' | 'user' }
) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const tenantScope = resolveTenantScope(req, options?.scope);
    if (tenantScope) {
      attachPreResponseInvalidation(res, tenantScope, namespaces);
    }
    next();
  };
}

const PREFIX_NAMESPACE_MAP: { prefix: string; namespaces: string[] }[] = [
  { prefix: '/api/v1/products', namespaces: ['products', 'inventory', 'reports'] },
  { prefix: '/api/v1/customers', namespaces: ['customers', 'reports', 'accounts'] },
  { prefix: '/api/v1/suppliers', namespaces: ['suppliers', 'reports', 'accounts'] },
  { prefix: '/api/v1/business', namespaces: ['business', 'reports'] },
  { prefix: '/api/v1/inventory', namespaces: ['inventory', 'products', 'reports'] },
  { prefix: '/api/v1/invoices', namespaces: ['invoices', 'inventory', 'products', 'customers', 'reports', 'accounts'] },
  { prefix: '/api/v1/purchases', namespaces: ['purchases', 'inventory', 'products', 'suppliers', 'reports', 'accounts'] },
  { prefix: '/api/v1/sales-returns', namespaces: ['invoices', 'inventory', 'products', 'customers', 'reports', 'accounts'] },
  { prefix: '/api/v1/purchase-returns', namespaces: ['purchases', 'inventory', 'products', 'suppliers', 'reports', 'accounts'] },
  { prefix: '/api/v1/purchase-orders', namespaces: ['purchases', 'inventory', 'products', 'reports'] },
  { prefix: '/api/v1/quotations', namespaces: ['quotations', 'invoices', 'inventory', 'products', 'customers', 'reports', 'accounts'] },
  { prefix: '/api/v1/expenses', namespaces: ['expenses', 'accounts', 'reports'] },
  { prefix: '/api/v1/accounts', namespaces: ['accounts', 'reports'] },
  { prefix: '/api/v1/banks', namespaces: ['accounts', 'business', 'reports'] },
  { prefix: '/api/v1/payment-modes', namespaces: ['accounts', 'business'] },
  { prefix: '/api/v1/wastage', namespaces: ['inventory', 'reports'] },
  { prefix: '/api/v1/cutting-optimizer', namespaces: ['inventory', 'reports'] },
  { prefix: '/api/v1/manufacturing', namespaces: ['inventory', 'products', 'reports'] },
  { prefix: '/api/v1/bom', namespaces: ['products', 'inventory', 'reports'] },
  { prefix: '/api/v1/reminders', namespaces: ['reminders'] },
  { prefix: '/api/v1/estimations', namespaces: ['estimations', 'reports'] },
  { prefix: '/api/v1/discount-schemes', namespaces: ['products', 'reports'] },
];

/**
 * Global post-auth invalidation hook mounted across routes so cross-module mutations
 * never serve stale cache from another namespace.
 */
export function autoInvalidateByRoute(req: AuthRequest, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const url = String(req.originalUrl || '');
  const matched = PREFIX_NAMESPACE_MAP.find((m) => url.startsWith(m.prefix));
  if (!matched) {
    next();
    return;
  }
  if (req.user?.businessId) {
    attachPreResponseInvalidation(res, String(req.user.businessId), matched.namespaces);
  }
  next();
}
