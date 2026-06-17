import { Router } from 'express';

export const dashboardRouter = Router();

// TODO(phase-2): aggregate metrics from Postgres (orders, products counts, revenue per company)
dashboardRouter.get('/:companyId/summary', (_req, res) => res.status(501).json({ todo: 'phase-2' }));
dashboardRouter.get('/:companyId/low-stock', (_req, res) => res.status(501).json({ todo: 'phase-2' }));
dashboardRouter.get('/:companyId/top-products', (_req, res) => res.status(501).json({ todo: 'phase-2' }));
