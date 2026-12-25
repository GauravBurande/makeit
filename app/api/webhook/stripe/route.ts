import { NextResponse } from "next/server";
import { headers } from "next/headers";
import Stripe from "stripe";
import connectMongo from "@/lib/mongoose";
import User from "@/models/User";
import Subscription from "@/models/Subscriptions";
import configs from "@/config";
import { env } from "@/env";
import { stripe } from "@/lib/stripe";
import {
  givesAccess,
  nextMonthlyReset,
  planLimits,
  PlanName,
} from "@/lib/plans";

const idOf = (x: string | { id: string } | null | undefined) =>
  typeof x === "string" ? x : x?.id;

export async function POST(req: Request) {
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(
      body,
      headers().get("stripe-signature")!,
      env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("Webhook signature verification failed.", err);
    return NextResponse.json(
      { error: "Webhook signature verification failed" },
      { status: 400 }
    );
  }

  try {
    if (!(await connectMongo())) throw new Error("Failed to connect to MongoDB");
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const id = idOf(session.subscription);
        if (id) await startPlan(id, session.client_reference_id);
        break;
      }
      case "invoice.paid": {
        const invoice = event.data.object as any;
        // Newer Stripe versions moved the subscription id under "parent".
        const id = idOf(
          invoice.subscription ??
            invoice.parent?.subscription_details?.subscription
        );
        if (id) await updatePlan(id, invoice.billing_reason === "subscription_cycle");
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await updatePlan((event.data.object as Stripe.Subscription).id, false);
        break;
    }
  } catch (err) {
    // An error answer makes Stripe send the event again later.
    console.error("Error processing webhook:", err);
    return NextResponse.json(
      { error: "Error processing webhook" },
      { status: 500 }
    );
  }
  return NextResponse.json({ received: true });
}

/** Reads the subscription as it is now, so events arriving late or out of order can't undo newer ones. */
async function readSubscription(id: string) {
  const sub = await stripe().subscriptions.retrieve(id);
  const price = sub.items.data[0].price;
  const plan = configs.pricing.find(
    (p) => p.priceId === price.id || p.yearlyPriceId === price.id
  )?.name as PlanName | undefined;
  if (!plan) return null; // Something else sold through the same Stripe account.
  return {
    plan,
    priceId: price.id,
    customerId: idOf(sub.customer)!,
    status: sub.status,
    planInterval: price.recurring?.interval === "year" ? "year" : "month",
    currentPeriodStart: new Date(sub.current_period_start * 1000),
    currentPeriodEnd: new Date(sub.current_period_end * 1000),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  };
}

type Details = NonNullable<Awaited<ReturnType<typeof readSubscription>>>;

const accessFor = (d: Details) =>
  givesAccess(d.status)
    ? {
        $set: {
          hasAccess: true,
          plan: d.plan,
          priceId: d.priceId,
          customerId: d.customerId,
          ...planLimits[d.plan],
        },
      }
    : {
        $set: { hasAccess: false },
        $unset: { plan: 1, imageLimit: 1, storageLimit: 1 },
      };

async function startPlan(id: string, userId: string | null) {
  const details = await readSubscription(id);
  if (!details || !userId) return;
  // Stripe can send the same event twice. Only the first may restart the image count.
  const before = await Subscription.findOneAndUpdate(
    { stripeSubscriptionId: id },
    {
      $set: details,
      $setOnInsert: {
        userId,
        ...(details.planInterval === "year" && {
          nextResetDate: nextMonthlyReset(
            details.currentPeriodStart,
            details.currentPeriodStart
          ),
        }),
      },
    },
    { upsert: true }
  );
  const saved = await Subscription.findOne({ stripeSubscriptionId: id });
  const access = accessFor(details);
  await User.updateOne(
    { _id: userId },
    {
      ...access,
      $set: {
        ...access.$set,
        customerId: details.customerId,
        subscription: saved!._id,
        ...(!before && { usedImages: 0 }),
      },
    }
  );
}

async function updatePlan(id: string, newPeriod: boolean) {
  const details = await readSubscription(id);
  if (!details) return;
  const saved = await Subscription.findOneAndUpdate(
    { stripeSubscriptionId: id },
    {
      $set: {
        ...details,
        ...(details.status === "canceled" && { endedAt: new Date() }),
        ...(newPeriod &&
          details.planInterval === "year" && {
            nextResetDate: nextMonthlyReset(
              details.currentPeriodStart,
              details.currentPeriodStart
            ),
          }),
      },
    },
    { new: true }
  );
  if (!saved) {
    // Either the checkout event hasn't arrived yet, and it sets everything, or the account was deleted.
    console.warn(`No saved subscription for ${id}`);
    return;
  }
  const access = accessFor(details);
  // Matching the subscription stops the end of an old plan from switching off a newer one.
  await User.updateOne(
    { _id: saved.userId, subscription: saved._id },
    {
      ...access,
      $set: { ...access.$set, ...(newPeriod && { usedImages: 0 }) },
    }
  );
}
