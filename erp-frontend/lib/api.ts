import axios from 'axios';

const isDev = process.env.NODE_ENV !== 'production';
const api = axios.create({
  baseURL: isDev ? 'http://localhost:5000/api/v1' : 'https://bizerp-api.vercel.app/api/v1',
  headers: { 
    'Content-Type': 'application/json'
  },
});

const SHARED_CHROME_PATHS = new Set([
  '/business',
  '/business/financial-year/available',
  '/invoices/due-alerts',
  '/purchases/due-alerts',
  '/reminders',
  '/accounts',
  '/banks',
  '/payment-modes',
]);
const SHARED_CHROME_TTL_MS = 25_000;
const sharedResponseCache = new Map<string, { expiresAt: number; response: any }>();
const sharedInflight = new Map<string, Promise<any>>();

export function clearSharedApiCache() {
  sharedResponseCache.clear();
  sharedInflight.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener('erp:refresh-reminders', clearSharedApiCache);
  window.addEventListener('erp:refresh-due-alerts', clearSharedApiCache);
  window.addEventListener('storage', clearSharedApiCache);
}

// Attach JWT token & AbortController signal forwarding to every request
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('erp_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.params && typeof config.params === 'object' && 'signal' in config.params) {
    const { signal, ...rest } = config.params as Record<string, any>;
    if (signal) config.signal = signal;
    config.params = rest;
  }
  return config;
});

// Global 401 handler + automatic shared-chrome cache invalidation on writes
api.interceptors.response.use(
  (res) => {
    const method = String(res?.config?.method || 'get').toLowerCase();
    if (method !== 'get') {
      clearSharedApiCache();
    }
    return res;
  },
  (error) => {
    if (error.response?.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('erp_token');
      clearSharedApiCache();
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

const originalGet = api.get.bind(api);
api.get = ((url: string, config?: any) => {
  const cleanUrl = String(url || '').split('?')[0];
  if (
    typeof window === 'undefined' ||
    !SHARED_CHROME_PATHS.has(cleanUrl) ||
    config?.skipCache
  ) {
    return originalGet(url, config);
  }

  const token = localStorage.getItem('erp_token') || '';
  const paramStr = config?.params ? JSON.stringify(config.params) : '';
  const cacheKey = `${token.slice(-16)}::${url}::${paramStr}`;

  const hit = sharedResponseCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return Promise.resolve(hit.response);
  }

  const pending = sharedInflight.get(cacheKey);
  if (pending) {
    return pending;
  }

  const reqPromise = originalGet(url, config)
    .then((res) => {
      sharedResponseCache.set(cacheKey, {
        expiresAt: Date.now() + SHARED_CHROME_TTL_MS,
        response: res,
      });
      return res;
    })
    .finally(() => {
      sharedInflight.delete(cacheKey);
    });

  sharedInflight.set(cacheKey, reqPromise);
  return reqPromise;
}) as typeof api.get;

export default api;
