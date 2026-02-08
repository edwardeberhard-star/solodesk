import Stripe from "stripe";

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Missing STRIPE_SECRET_KEY");
  return new Stripe(key, { apiVersion: "2024-06-20" });
}

export async function createCheckoutSession({ invoice, customer, successUrl, cancelUrl }) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: customer.email || undefined,
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: `Invoice ${invoice.invoice_number}` },
          unit_amount: invoice.total_cents
        },
        quantity: 1
      }
    ],
    metadata: { invoice_id: invoice.id, invoice_number: invoice.invoice_number },
    success_url: successUrl,
    cancel_url: cancelUrl
  });
  return session;
}
