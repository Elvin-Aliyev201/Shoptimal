import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router as ExpressRouter,
} from 'express';
import { requireAuth, requireCompany, requireUserType } from '@shoptimal/shared-auth';
import { env } from '../env.js';
import {
  authenticatedOrderRateLimitKey,
  createFixedWindowRateLimiter,
  publicCheckoutRateLimitKey,
} from '../middleware/rate-limit.js';
import {
  createOrderController,
  getOrderController,
  listOrdersController,
  updateOrderStatusController,
} from '../controllers/orders.controller.js';

type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function asyncRoute(handler: AsyncRouteHandler): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

export const ordersRouter: ExpressRouter = Router();

const publicCheckoutRateLimiter = createFixedWindowRateLimiter({
  name: 'public-checkout',
  windowMs: 60_000,
  maxRequests: 10,
  keyGenerator: publicCheckoutRateLimitKey,
});

const authenticatedOrderRateLimiter = createFixedWindowRateLimiter({
  name: 'authenticated-orders',
  windowMs: 5 * 60_000,
  maxRequests: 300,
  keyGenerator: authenticatedOrderRateLimitKey,
});

ordersRouter.post('/', publicCheckoutRateLimiter, asyncRoute(createOrderController));

ordersRouter.use(requireAuth(env.JWT_SECRET), requireUserType('company'), requireCompany());
ordersRouter.use(authenticatedOrderRateLimiter);

ordersRouter.get('/', asyncRoute(listOrdersController));
ordersRouter.get('/:id', asyncRoute(getOrderController));
ordersRouter.patch('/:id/status', asyncRoute(updateOrderStatusController));
