import { useAuthStore } from "@/stores/auth.store";

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
// Oxblood, same as --color-velvet (Razorpay only accepts hex)
const THEME_COLOR = "#6A1023";

/** Response of POST /payments/order. `key` is the Razorpay key that owns the order. */
export interface PaymentOrder {
  order: { id: string; amount: number; currency: string };
  paymentId: string;
  key: string;
}

export interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => { open: () => void };

function loadCheckout(): Promise<RazorpayConstructor> {
  const w = window as unknown as { Razorpay?: RazorpayConstructor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay did not load")));
    script.onerror = () => {
      script.remove(); // so the next attempt downloads it again
      reject(new Error("Razorpay did not load"));
    };
    document.body.appendChild(script);
  });
}

/** Opens Razorpay checkout. Rejects when the gateway script cannot be loaded. */
export async function openRazorpayCheckout(
  payment: PaymentOrder,
  bookingId: string,
  callbacks: { onPaid: (response: RazorpayResponse) => void; onDismiss: () => void },
): Promise<void> {
  const Razorpay = await loadCheckout();
  const user = useAuthStore.getState().user;
  new Razorpay({
    key: payment.key,
    amount: payment.order.amount,
    currency: payment.order.currency,
    order_id: payment.order.id,
    name: "BookYourShow",
    description: `Booking ${bookingId}`,
    handler: callbacks.onPaid,
    modal: { ondismiss: callbacks.onDismiss },
    // Saves the customer re-typing their details in Razorpay
    prefill: { email: user?.email || "", contact: user?.phone || "" },
    theme: { color: THEME_COLOR },
  }).open();
}
