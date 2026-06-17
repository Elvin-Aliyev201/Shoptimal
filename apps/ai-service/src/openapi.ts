import type { Application } from 'express';
import swaggerUi from 'swagger-ui-express';

export const spec = {
  openapi: '3.0.3' as const,
  info: { title: 'Shoptimal · ai', version: '0.0.0', description: 'LLM sales agent. Receives WA/IG/TG webhooks, queries catalog, builds product links, sends replies.' },
  tags: [{ name: 'webhooks' }, { name: 'send' }],
  paths: {
    '/health':                       { get:  { summary: 'Liveness', responses: { '200': { description: 'OK' } } } },
    '/webhooks/whatsapp':            { get:  { summary: 'WA verify',  tags: ['webhooks'], responses: { '200': { description: 'OK' } } },
                                       post: { summary: 'WA event',   tags: ['webhooks'], responses: { '200': { description: 'ack' } } } },
    '/webhooks/instagram':           { get:  { summary: 'IG verify',  tags: ['webhooks'], responses: { '200': { description: 'OK' } } },
                                       post: { summary: 'IG event',   tags: ['webhooks'], responses: { '200': { description: 'ack' } } } },
    '/webhooks/telegram/{botToken}': { post: { summary: 'TG event', tags: ['webhooks'], parameters: [{ name: 'botToken', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'ack' } } } },
    '/send':                         { post: { summary: 'Send outgoing message', tags: ['send'], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['channel','to','text'], properties: { channel: { type: 'string', enum: ['whatsapp','instagram','telegram'] }, to: { type: 'string' }, text: { type: 'string' } } } } } }, responses: { '200': { description: 'OK' } } } },
  },
};

export function mountSwagger(app: Application, basePath = '/docs') {
  app.get(`${basePath}.json`, (_req, res) => res.json(spec));
  app.use(basePath, swaggerUi.serveFiles(spec, {}), swaggerUi.setup(spec));
}
