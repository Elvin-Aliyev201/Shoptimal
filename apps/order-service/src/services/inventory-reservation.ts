import type { InventoryStatus } from '../models/order.model.js';

export interface InventoryReservationRequirementItem {
  stock?: number;
  stockTrackingEnabled?: boolean;
}

export interface InventoryReservationDecision {
  inventoryStatus: Extract<InventoryStatus, 'not_required' | 'pending'>;
  inventoryCheckedAt?: Date;
}

export function determineInventoryReservationRequirement(
  items: readonly InventoryReservationRequirementItem[],
  checkedAt = new Date(),
): InventoryReservationDecision {
  const hasExplicitTrackingEnabled = items.some((item) => item.stockTrackingEnabled === true);
  const hasExplicitTrackingDisabled = items.some((item) => item.stockTrackingEnabled === false);

  // Catalog currently exposes stock, but no reservation endpoint or stable tracking flag.
  // Treat stock as a future reservation signal only; do not reject or deduct from it.
  const hasStockWithoutTrackingFlag = items.some(
    (item) => item.stockTrackingEnabled === undefined && item.stock !== undefined,
  );

  if (hasExplicitTrackingEnabled || hasStockWithoutTrackingFlag) {
    return { inventoryStatus: 'pending', inventoryCheckedAt: checkedAt };
  }

  if (hasExplicitTrackingDisabled) {
    return { inventoryStatus: 'not_required', inventoryCheckedAt: checkedAt };
  }

  return { inventoryStatus: 'not_required' };
}
