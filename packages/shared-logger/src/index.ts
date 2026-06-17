import pino from 'pino';

export function createLogger(service: string) {
  const isDev = process.env.NODE_ENV !== 'production';
  return pino({
    name: service,
    level: process.env.LOG_LEVEL ?? 'info',
    base: { service },
    transport: isDev ? { target: 'pino-pretty', options: { colorize: true } } : undefined,
  });
}

export type Logger = ReturnType<typeof createLogger>;
