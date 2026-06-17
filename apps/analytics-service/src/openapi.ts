import type { Application } from 'express';
import swaggerUi from 'swagger-ui-express';

export const spec = {
  openapi: '3.0.3' as const,
  info: { title: 'Shoptimal · analytics', version: '0.0.0', description: 'Per-company dashboards: KPIs, low-stock, top products.' },
  tags: [{ name: 'dashboard' }],
  paths: {
    '/health': { get: { summary: 'Liveness', responses: { '200': { description: 'OK' } } } },
    '/dashboard/{companyId}/summary':      { get: { summary: 'KPI summary', tags: ['dashboard'], parameters: [{ name: 'companyId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } } },
    '/dashboard/{companyId}/low-stock':    { get: { summary: 'Low-stock products', tags: ['dashboard'], parameters: [{ name: 'companyId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } } },
    '/dashboard/{companyId}/top-products': { get: { summary: 'Top selling products', tags: ['dashboard'], parameters: [{ name: 'companyId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } } },
  },
};

export function mountSwagger(app: Application, basePath = '/docs') {
  app.get(`${basePath}.json`, (_req, res) => res.json(spec));
  app.use(basePath, swaggerUi.serveFiles(spec, {}), swaggerUi.setup(spec));
}
