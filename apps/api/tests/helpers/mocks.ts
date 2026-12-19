import { vi } from 'vitest';

// Shared spies for external systems. Each test file calls vi.mock() with these.
export const razorpayMock = {
  ordersCreate: vi.fn(async (opts: { amount: number; currency: string }) => ({
    id: `order_${Math.random().toString(36).slice(2, 12)}`,
    amount: opts.amount,
    currency: opts.currency,
  })),
  paymentsRefund: vi.fn(async () => ({ id: `rfnd_${Math.random().toString(36).slice(2, 12)}` })),
};
