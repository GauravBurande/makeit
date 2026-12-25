import { NextResponse } from "next/server";
import configs from "@/config";
import { currentUserId } from "@/lib/session";
import { createCheckout, createCustomerPortal } from "@/lib/stripe";
import connectMongo from "@/lib/mongoose";
import User from "@/models/User";

const ourPrices = new Set(
  configs.pricing.flatMap((plan) => [plan.priceId, plan.yearlyPriceId])
);

export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "You must be logged in to create a checkout session" },
      { status: 401 }
    );
  }
  try {
    const { priceId } = await req.json();
    if (!ourPrices.has(priceId)) {
      return NextResponse.json({ error: "Unknown plan" }, { status: 400 });
    }
    await connectMongo();
    const user = await User.findById(userId);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const returnUrl = `${new URL(req.url).origin}/studio`;
    // Someone with a plan changes it in the billing portal. A second checkout would charge them twice.
    const url =
      user.hasAccess && user.customerId
        ? await createCustomerPortal({ customerId: user.customerId, returnUrl })
        : await createCheckout({
            priceId,
            mode: "subscription",
            successUrl: returnUrl,
            cancelUrl: returnUrl,
            clientReferenceId: userId,
            user,
          });
    if (!url) throw new Error("Stripe returned no address");
    return NextResponse.json({ url });
  } catch (e) {
    console.error("Error creating checkout:", e);
    return NextResponse.json(
      { error: "Checkout could not be opened. Please try again." },
      { status: 500 }
    );
  }
}
