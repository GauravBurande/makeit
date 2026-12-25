import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectMongo from "@/lib/mongoose";
import { deleteImages } from "@/lib/r2";
import { currentUserId } from "@/lib/session";
import { cancelSubscription } from "@/lib/stripe";
import BeforeImage from "@/models/BeforeImages";
import InteriorImage from "@/models/InteriorImage";
import Subscription from "@/models/Subscriptions";
import User from "@/models/User";

/** Deletes the signed-in person's own account. The email is only a "yes, I mean it" check. */
export async function DELETE(request: Request) {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  try {
    const { email } = await request.json().catch(() => ({}));
    if (!(await connectMongo())) throw new Error("Failed to connect to MongoDB");

    const user = await User.findById(userId);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (String(email ?? "").trim().toLowerCase() !== user.email?.toLowerCase()) {
      return NextResponse.json(
        { error: "That isn't the email address of this account." },
        { status: 403 }
      );
    }

    // Stop the billing first. If that fails, keep the account so nobody pays for one that is gone.
    const subscriptions = await Subscription.find({ userId });
    for (const sub of subscriptions) {
      if (sub.status !== "canceled") await cancelSubscription(sub.stripeSubscriptionId);
    }

    const [uploads, designs] = await Promise.all([
      BeforeImage.find({ userId }, "imageUrl"),
      InteriorImage.find({ userId }, "afterImage"),
    ]);
    await deleteImages([
      ...uploads.map((image) => image.imageUrl),
      ...designs.map((image) => image.afterImage ?? ""),
    ]);
    await Promise.all([
      BeforeImage.deleteMany({ userId }),
      InteriorImage.deleteMany({ userId }),
      Subscription.deleteMany({ userId }),
      // The sign-in link to Google. Left behind, it would stop the person from ever signing up again.
      mongoose.connection.collection("accounts").deleteMany({ userId: user._id }),
    ]);
    await User.deleteOne({ _id: userId });
    return NextResponse.json({ message: "User deleted successfully" });
  } catch (error) {
    console.error("Error deleting user:", error);
    return NextResponse.json(
      { error: "Your account could not be deleted. Please contact support." },
      { status: 500 }
    );
  }
}
