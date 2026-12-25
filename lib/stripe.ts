import { env } from "@/env";
import Stripe from "stripe";

let client: Stripe | undefined;
export const stripe = () =>
  (client ??= new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: "2024-06-20" }));

/** Stops a subscription now. One that Stripe has already ended or no longer knows counts as stopped. */
export async function cancelSubscription(id: string) {
  try {
    const sub = await stripe().subscriptions.retrieve(id);
    if (sub.status !== "canceled" && sub.status !== "incomplete_expired") {
      await stripe().subscriptions.cancel(id);
    }
  } catch (error) {
    if ((error as { code?: string })?.code !== "resource_missing") throw error;
  }
}

interface CreateCheckoutParams {
  priceId: string;
  mode: Stripe.Checkout.SessionCreateParams.Mode;
  successUrl: string;
  cancelUrl: string;
  couponId?: string;
  clientReferenceId?: string;
  user?: {
    customerId?: string;
    email?: string;
  };
}

export const createCheckout = async ({
  priceId,
  mode,
  successUrl,
  cancelUrl,
  couponId,
  clientReferenceId,
  user,
}: CreateCheckoutParams): Promise<string | null> => {
  const client = stripe();

  const extraParams: Partial<Stripe.Checkout.SessionCreateParams> = {};

  if (user?.customerId) {
    extraParams.customer = user.customerId;
  } else {
    if (mode === "payment") {
      extraParams.customer_creation = "always";
      extraParams.payment_intent_data = { setup_future_usage: "on_session" };
    }
    if (user?.email) {
      extraParams.customer_email = user.email;
    }
    extraParams.tax_id_collection = { enabled: true };
  }

  const stripeSession = await client.checkout.sessions.create({
    mode,
    allow_promotion_codes: true,
    client_reference_id: clientReferenceId,
    line_items: [
      {
        price: priceId,
        quantity: 1,
      },
    ],
    discounts: couponId
      ? [
          {
            coupon: couponId,
          },
        ]
      : undefined,
    success_url: successUrl,
    cancel_url: cancelUrl,
    ...extraParams,
  });

  return stripeSession.url;
};

interface CreateCustomerPortalParams {
  customerId: string;
  returnUrl: string;
}

export const createCustomerPortal = async ({
  customerId,
  returnUrl,
}: CreateCustomerPortalParams): Promise<string | null> => {
  try {
    const client = stripe();

    const portalSession = await client.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });

    return portalSession.url;
  } catch (e) {
    console.error(e);
    return null;
  }
};

export const findCheckoutSession = async (
  sessionId: string
): Promise<Stripe.Checkout.Session | null> => {
  try {
    const client = stripe();

    const session = await client.checkout.sessions.retrieve(sessionId, {
      expand: ["line_items"],
    });

    return session;
  } catch (e) {
    console.error(e);
    return null;
  }
};
