import type { AllocationStatus, Order } from './order.entities.js';

type OrderState = NonNullable<Order['status']>;

export const orderTransitions: Partial<Record<OrderState, readonly OrderState[]>> = {
  awaiting_deposit: ['in_production', 'cancelled'],
  in_production: ['delivered', 'disputed', 'completed', 'cancelled'],
  delivered: ['disputed', 'completed'],
  disputed: ['delivered', 'in_production', 'completed'],
};

export const allocationTransitions: Partial<Record<AllocationStatus, readonly AllocationStatus[]>> =
  {
    pending: ['in_production', 'cancelled', 'reallocated'],
    in_production: ['packed', 'cancelled', 'reallocated'],
    packed: ['in_transit', 'cancelled'],
    // Về `packed` khi chuyến giao không thành công và chưa giao được cành nào.
    in_transit: ['delivered', 'packed'],
    delivered: ['confirmed', 'disputed'],
    disputed: ['confirmed', 'delivered'],
  };
