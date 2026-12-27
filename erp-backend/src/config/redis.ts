import Redis, { RedisOptions } from 'ioredis';

export type RedisRuntimeStatus = 'disabled' | 'connecting' | 'ready' | 'degraded';

let redisClient: Redis | null = null;
let initialized = false;
let currentStatus: RedisRuntimeStatus = 'disabled';
let lastErrorMsg: string | null = null;
let connectPromise: Promise<void> | null = null;

function isRedisConfigured(): boolean {
  if (process.env.REDIS_ENABLED === 'false' || process.env.NODE_ENV === 'test') {
    return false;
  }
  return Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);
}

export function getRedisKeyPrefix(): string {
  return (process.env.REDIS_KEY_PREFIX || 'bizerp').trim() || 'bizerp';
}

function buildRedisOptions(): RedisOptions {
  const connectTimeout = parseInt(process.env.REDIS_CONNECT_TIMEOUT_MS || '2000', 10) || 2000;
  const base: RedisOptions = {
    connectTimeout,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: true,
    retryStrategy(times: number) {
      // Stop tight retry loops in serverless or local dev when Redis is offline
      if (times > 3) return null;
      return Math.min(times * 400, 1500);
    },
  };

  if (process.env.REDIS_TLS === 'true') {
    base.tls = { rejectUnauthorized: process.env.REDIS_TLS_REJECT_UNAUTHORIZED !== 'false' };
  }

  return base;
}

/**
 * Initializes (once) and returns the Redis client if ready, or null when disabled/unavailable.
 * Connection errors never throw into request handlers; callers fall back seamlessly to MongoDB.
 */
export function getRedisClient(): Redis | null {
  if (!isRedisConfigured()) {
    currentStatus = 'disabled';
    return null;
  }

  if (!initialized) {
    initialized = true;
    currentStatus = 'connecting';
    try {
      const opts = buildRedisOptions();
      if (process.env.REDIS_URL) {
        redisClient = new Redis(process.env.REDIS_URL, opts);
      } else {
        redisClient = new Redis({
          ...opts,
          host: process.env.REDIS_HOST || '127.0.0.1',
          port: parseInt(process.env.REDIS_PORT || '6379', 10) || 6379,
          password: process.env.REDIS_PASSWORD || undefined,
        });
      }

      redisClient.on('ready', () => {
        currentStatus = 'ready';
        lastErrorMsg = null;
        console.info('[Redis] Connected and ready for caching');
      });

      redisClient.on('error', (err: Error) => {
        currentStatus = 'degraded';
        // Never log connection strings or credentials
        lastErrorMsg = err?.name || 'RedisError';
        if (process.env.NODE_ENV !== 'test') {
          console.warn(`[Redis] Unavailable (${lastErrorMsg}); serving directly from MongoDB`);
        }
      });

      redisClient.on('close', () => {
        if (currentStatus === 'ready') currentStatus = 'degraded';
      });

      connectPromise = redisClient
        .connect()
        .catch(() => {
          currentStatus = 'degraded';
        })
        .finally(() => {
          connectPromise = null;
        });
    } catch (err: any) {
      currentStatus = 'degraded';
      lastErrorMsg = err?.name || 'InitError';
      redisClient = null;
      connectPromise = null;
    }
  }

  if (!redisClient || currentStatus !== 'ready') {
    return null;
  }
  return redisClient;
}

/**
 * Waits briefly for an in-flight Redis connection (e.g. during cold serverless mutations)
 * so cache invalidation is not silently skipped right after a database write.
 */
export async function waitForRedisClient(timeoutMs = 1500): Promise<Redis | null> {
  const ready = getRedisClient();
  if (ready) return ready;
  if (!redisClient || currentStatus !== 'connecting' || !connectPromise) {
    return null;
  }
  await Promise.race([
    connectPromise,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
  return getRedisClient();
}

export async function pingRedis(): Promise<{
  enabled: boolean;
  status: RedisRuntimeStatus;
  latencyMs: number | null;
  error: string | null;
}> {
  if (!isRedisConfigured()) {
    return { enabled: false, status: 'disabled', latencyMs: null, error: null };
  }

  const client = getRedisClient();
  if (!client) {
    return {
      enabled: true,
      status: currentStatus,
      latencyMs: null,
      error: lastErrorMsg,
    };
  }

  const start = Date.now();
  try {
    await Promise.race([
      client.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 1000)),
    ]);
    return {
      enabled: true,
      status: 'ready',
      latencyMs: Date.now() - start,
      error: null,
    };
  } catch (err: any) {
    currentStatus = 'degraded';
    return {
      enabled: true,
      status: 'degraded',
      latencyMs: null,
      error: err?.message || 'PingFailed',
    };
  }
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    } finally {
      redisClient = null;
      initialized = false;
      currentStatus = 'disabled';
    }
  }
}
