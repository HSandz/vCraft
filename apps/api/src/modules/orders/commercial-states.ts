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
    in_transit: ['delivered'],
    delivered: ['confirmed', 'disputed'],
    disputed: ['confirmed', 'delivered'],
  };
