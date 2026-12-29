import mongoose from 'mongoose';

let isConnected = false;
let listenersAttached = false;
let connectPromise = null;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    isConnected = mongoose.connection.readyState === 1;
  });

  mongoose.connection.on('disconnected', () => {
    isConnected = false;
  });

  mongoose.connection.on('close', () => {
    isConnected = false;
  });

  mongoose.connection.on('error', (err) => {
    isConnected = mongoose.connection.readyState === 1;
    console.warn('[Database] MongoDB connection error:', err?.message || err);
  });
}

export async function connectToDatabase(uri) {
  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    isConnected = true;
    return true;
  }

  const mongoUri = uri || process.env.MONGODB_URI;
  if (!mongoUri || (process.env.NODE_ENV === 'test' && !process.env.TEST_WITH_MONGO)) {
    isConnected = false;
    console.info('[Database] Test mode or MONGODB_URI not set; using clean high-performance in-memory repository.');
    return false;
  }

  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    try {
      mongoose.set('strictQuery', false);
      const conn = await mongoose.connect(mongoUri, {
        maxPoolSize: 5,
        maxIdleTimeMS: 30000,
        serverSelectionTimeoutMS: 3000,
        connectTimeoutMS: 4000,
        socketTimeoutMS: 45000,
        bufferCommands: false,
      });

      isConnected = conn.connection.readyState === 1;
      const sanitizedUri = mongoUri.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
      console.log(`[Database] Successfully connected to MongoDB (${sanitizedUri})`);
      return isConnected;
    } catch (error) {
      isConnected = false;
      console.warn(`[Database] MongoDB connection not established: ${error.message}`);
      console.info('[Database] Switching to clean high-performance fallback repository.');
      return false;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

export function isDatabaseConnected() {
  return isConnected && mongoose.connection.readyState === 1;
}

export async function disconnectDatabase() {
  connectPromise = null;
  if (mongoose.connection.readyState !== 0 || isConnected) {
    await mongoose.disconnect();
    isConnected = false;
  }
}
