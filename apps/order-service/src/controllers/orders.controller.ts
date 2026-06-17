import type { Request, Response } from 'express';
import { DomainError } from '@shoptimal/shared-errors';
import {
  createOrder,
  getOrderById,
  listOrders,
  updateOrderStatus,
} from '../services/order.service.js';
import { setResponseLogContext } from '../middleware/request-context.js';
import { normalizeIdempotencyKey } from '../services/order-idempotency.js';
import {
  authSubjectSchema,
  companyIdSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  orderParamsSchema,
  updateOrderStatusSchema,
} from '../validation/orders.js';

export async function createOrderController(req: Request, res: Response): Promise<void> {
  const input = createOrderSchema.parse(req.body);
  const idempotencyKey = normalizeIdempotencyKey(req.get('Idempotency-Key'));
  const result = await createOrder({
    ...input,
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
  setResponseLogContext(res, {
    companyId: result.order.companyId,
    orderId: result.order.orderId,
    orderNumber: result.order.orderNumber,
  });
  res.status(result.replayed ? 200 : 201).json(result.order);
}

export async function listOrdersController(req: Request, res: Response): Promise<void> {
  const query = listOrdersQuerySchema.parse(req.query);
  const companyId = requireCompanyId(req);
  setResponseLogContext(res, { companyId });
  const result = await listOrders({
    companyId,
    ...query,
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
  res.json(result);
}

export async function getOrderController(req: Request, res: Response): Promise<void> {
  const { id } = orderParamsSchema.parse(req.params);
  const companyId = requireCompanyId(req);
  setResponseLogContext(res, { companyId, orderId: id });
  const order = await getOrderById({
    companyId,
    orderId: id,
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
  setResponseLogContext(res, { companyId: order.companyId, orderId: order.orderId, orderNumber: order.orderNumber });
  res.json(order);
}

export async function updateOrderStatusController(req: Request, res: Response): Promise<void> {
  const { id } = orderParamsSchema.parse(req.params);
  const { cancellationType, reason, status } = updateOrderStatusSchema.parse(req.body);
  const actor = changedBy(req);
  const companyId = requireCompanyId(req);
  setResponseLogContext(res, { companyId, orderId: id });
  const order = await updateOrderStatus({
    companyId,
    orderId: id,
    status,
    ...(reason ? { reason } : {}),
    ...(cancellationType ? { cancellationType } : {}),
    ...(actor ? { changedBy: actor } : {}),
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
  setResponseLogContext(res, { companyId: order.companyId, orderId: order.orderId, orderNumber: order.orderNumber });
  res.json(order);
}

function changedBy(req: Request): string {
  const result = authSubjectSchema.safeParse(req.user?.sub);
  if (!result.success) {
    throw new DomainError('invalid_auth_context', 'invalid auth context', 403);
  }
  return result.data;
}

function requireCompanyId(req: Request): string {
  const companyId = req.user?.companyId;
  if (!companyId) {
    throw new DomainError('no_company', 'create a company first', 403);
  }
  const result = companyIdSchema.safeParse(companyId);
  if (!result.success) {
    throw new DomainError('invalid_company_context', 'invalid company context', 403);
  }
  return result.data;
}
