import type { Server } from 'node:http';
import { createLogger } from '@shoptimal/shared-logger';
import { createApp } from './app.js';
import { env } from './env.js';
import { connectMongo, disconnectMongo } from './db/mongo.js';

const log = createLogger('order-service');
const app = createApp();

let server: Server | undefined;
let shuttingDown = false;

async function start() {
  try {
    await connectMongo();
    server = await listen();
    log.info(`order-service on :${env.ORDER_PORT}`);
  } catch (err) {
    log.error({ err }, 'order-service failed to start');
    await disconnectMongo().catch((disconnectErr) =>
      log.error({ err: disconnectErr }, 'MongoDB disconnect failed after startup error'),
    );
    process.exit(1);
  }
}

function listen(): Promise<Server> {
  return new Promise((resolve, reject) => {
    const nextServer = app.listen(env.ORDER_PORT);
    nextServer.once('listening', () => resolve(nextServer));
    nextServer.once('error', reject);
  });
}

async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info({ signal }, 'shutdown signal received');

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      log.info('HTTP server closed');
    }
    await disconnectMongo();
    process.exit(0);
  } catch (err) {
    log.error({ err }, 'graceful shutdown failed');
    process.exit(1);
  }
}

process.on('SIGINT', (signal) => void shutdown(signal));
process.on('SIGTERM', (signal) => void shutdown(signal));

await start();
