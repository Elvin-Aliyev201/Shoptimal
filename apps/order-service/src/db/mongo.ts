import mongoose from 'mongoose';
import { createLogger } from '@shoptimal/shared-logger';
import { env } from '../env.js';

const log = createLogger('order-service:mongo');

function redactMongoUri(uri: string): string {
  try {
    const url = new URL(uri);
    if (url.username) url.username = '***';
    if (url.password) url.password = '***';
    return url.toString();
  } catch {
    return '<invalid-mongodb-uri>';
  }
}

export async function connectMongo(): Promise<typeof mongoose> {
  const redactedUri = redactMongoUri(env.MONGODB_URI);
  log.info({ uri: redactedUri }, 'connecting to MongoDB');
  const connection = await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
  });
  const db = connection.connection.db;
  if (!db) {
    throw new Error('MongoDB database handle is not available after connection');
  }
  await db.command({ ping: 1 });
  await db.command({ listCollections: 1, nameOnly: true });
  log.info(
    {
      host: connection.connection.host,
      name: connection.connection.name,
      readyState: connection.connection.readyState,
    },
    'MongoDB connected',
  );
  return connection;
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }
  await mongoose.disconnect();
  log.info('MongoDB disconnected');
}

export function isMongoReady(): boolean {
  return mongoose.connection.readyState === 1;
}
