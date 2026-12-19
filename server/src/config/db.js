import mongoose from 'mongoose';
import { env } from './env.js';

let listenersAttached = false;

export async function connectDB(uri = env.MONGODB_URI) {
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Set MONGODB_URI in server/.env before starting the server.'
    );
  }

  mongoose.set('strictQuery', true);

  if (!listenersAttached) {
    mongoose.connection.on('error', (err) => {
      console.error('[FitZone DB] MongoDB connection error:', err.message);
    });
    mongoose.connection.on('disconnected', () => {
      if (env.NODE_ENV !== 'test') {
        console.warn('[FitZone DB] MongoDB disconnected.');
      }
    });
    listenersAttached = true;
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  if (env.NODE_ENV !== 'test') {
    console.info('[FitZone DB] Connected to MongoDB Atlas.');
  }

  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
