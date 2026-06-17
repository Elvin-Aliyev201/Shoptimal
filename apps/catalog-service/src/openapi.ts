import type { Application } from 'express';
import swaggerUi from 'swagger-ui-express';

export const spec = {
  openapi: '3.0.3' as const,
  info: { title: 'Shoptimal · catalog', version: '0.0.0', description: 'Companies, products + variants, categories, Elasticsearch search.' },
  tags: [{ name: 'companies' }, { name: 'products' }, { name: 'categories' }, { name: 'search' }],
  paths: {
    '/health':            { get:  { summary: 'Liveness', responses: { '200': { description: 'OK' } } } },
    '/companies':         { get: { summary: 'List companies', tags: ['companies'], responses: { '501': { description: 'TODO phase-2' } } },
                            post: { summary: 'Create company', tags: ['companies'], responses: { '501': { description: 'TODO phase-2' } } } },
    '/companies/{slug}':  { get: { summary: 'Get by slug', tags: ['companies'], parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } } },
    '/products':          { get: { summary: 'List products', tags: ['products'], responses: { '501': { description: 'TODO phase-2' } } },
                            post: { summary: 'Create product', tags: ['products'], responses: { '501': { description: 'TODO phase-2' } } } },
    '/products/{id}':     { get:    { summary: 'Get product', tags: ['products'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } },
                            patch:  { summary: 'Update', tags: ['products'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } },
                            delete: { summary: 'Delete', tags: ['products'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '501': { description: 'TODO phase-2' } } } },
    '/categories':        { get: { summary: 'List categories', tags: ['categories'], responses: { '501': { description: 'TODO phase-2' } } },
                            post: { summary: 'Create category', tags: ['categories'], responses: { '501': { description: 'TODO phase-2' } } } },
    '/search/products':   { post: { summary: 'Search via Elasticsearch', tags: ['search'], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['companyId','query'], properties: { companyId: { type: 'string' }, query: { type: 'string' }, filters: { type: 'object' }, limit: { type: 'integer' } } } } } }, responses: { '200': { description: 'OK' } } } },
    '/search/ping':       { get: { summary: 'ES liveness', tags: ['search'], responses: { '200': { description: 'OK' }, '503': { description: 'ES down' } } } },
  },
};

export function mountSwagger(app: Application, basePath = '/docs') {
  app.get(`${basePath}.json`, (_req, res) => res.json(spec));
  app.use(basePath, swaggerUi.serveFiles(spec, {}), swaggerUi.setup(spec));
}
