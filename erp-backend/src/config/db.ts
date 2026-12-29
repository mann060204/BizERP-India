import mongoose from 'mongoose';
import dns from 'dns';

// Fix for local development: Force Node.js to use Google's DNS servers
// This completely bypasses ISP DNS blocking of mongodb+srv:// SRV records
if (process.env.NODE_ENV === 'development') {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
}

const g = globalThis as unknown as {
  __bizerpMongoConnectPromise?: Promise<typeof mongoose> | null;
  __bizerpMongoListenersAttached?: boolean;
  __bizerpGstinIndexChecked?: boolean;
};

function attachConnectionListeners() {
  if (g.__bizerpMongoListenersAttached) return;
  g.__bizerpMongoListenersAttached = true;

  mongoose.connection.on('disconnected', () => {
    g.__bizerpMongoConnectPromise = null;
  });
  mongoose.connection.on('error', () => {
    g.__bizerpMongoConnectPromise = null;
  });
}

/**
 * Ensures an active (readyState === 1) Mongoose connection before running DB queries.
 * Correctly awaits in-flight connecting promises (readyState === 2) and recovers from
 * dropped/disconnecting states in serverless environments instead of letting queries buffer.
 */
const connectDB = async () => {
  attachConnectionListeners();

  // Only treat readyState === 1 (connected) as ready; readyState 2 (connecting) & 3 (disconnecting) are NOT ready
  if (mongoose.connection.readyState === 1) {
    return;
  }

  try {
    if (mongoose.connection.readyState === 3) {
      await mongoose.disconnect().catch(() => {});
      g.__bizerpMongoConnectPromise = null;
    }

    if (!g.__bizerpMongoConnectPromise) {
      const uri = process.env.MONGODB_URI as string;
      if (!uri) {
        throw new Error('MONGODB_URI environment variable is not set');
      }

      const isServerless = Boolean(process.env.VERCEL);
      g.__bizerpMongoConnectPromise = mongoose
        .connect(uri, {
          serverSelectionTimeoutMS: 8000,
          connectTimeoutMS: 8000,
          socketTimeoutMS: 30000,
          maxPoolSize: isServerless ? 10 : 20,
          minPoolSize: isServerless ? 0 : 2,
        })
        .catch((err) => {
          g.__bizerpMongoConnectPromise = null;
          throw err;
        });
    }

    const conn = await g.__bizerpMongoConnectPromise;

    if (Number(mongoose.connection.readyState) !== mongoose.ConnectionStates.connected) {
      await mongoose.connection.asPromise();
    }

    if (!g.__bizerpGstinIndexChecked) {
      g.__bizerpGstinIndexChecked = true;
      console.log(`MongoDB Connected: ${conn.connection.host}`);
      // Drop the gstin_1 unique index to allow multiple FYs to share the same GSTIN
      try {
        await conn.connection.db?.collection('businesses').dropIndex('gstin_1');
        console.log('Dropped gstin_1 index successfully');
      } catch (e: any) {
        if (e.codeName !== 'IndexNotFound') {
          console.error('Failed to drop gstin_1 index:', e.message);
        }
      }
    }
  } catch (error: any) {
    g.__bizerpMongoConnectPromise = null;
    console.error(`Error connecting to MongoDB: ${error.message}`);
    // DO NOT process.exit(1) in serverless, let it throw so the API returns a 500
    throw error;
  }
};

export default connectDB;
