import User from "@/models/User";
import Subscription from "@/models/Subscriptions";
import { imageAllowance, nextMonthlyReset } from "@/lib/plans";

/** Yearly plans are billed once a year but promise images per month, so their count restarts monthly here. */
export async function resetYearlyUsage(userId: string, now = new Date()) {
  const user = await User.findById(userId, "subscription hasAccess");
  if (!user?.hasAccess || !user.subscription) return;
  const sub = await Subscription.findById(user.subscription);
  if (!sub || sub.planInterval !== "year") return;
  if (sub.nextResetDate && sub.nextResetDate > now) return;
  // Matching the old date means only one of several requests at once does the reset.
  const claimed = await Subscription.updateOne(
    { _id: sub._id, nextResetDate: sub.nextResetDate ?? null },
    { $set: { nextResetDate: nextMonthlyReset(sub.currentPeriodStart, now) } }
  );
  if (claimed.modifiedCount) {
    await User.updateOne({ _id: userId }, { $set: { usedImages: 0 } });
  }
}

/** Takes one image from the person's allowance before we pay to make it. False when none are left. */
export async function reserveImage(userId: string): Promise<boolean> {
  await resetYearlyUsage(userId);
  const user = await User.findById(userId, "hasAccess plan imageLimit");
  if (!user) return false;
  const limit = imageAllowance(user);
  if (limit < 1) return false;
  const taken = await User.updateOne(
    {
      _id: userId,
      $or: [{ usedImages: { $lt: limit } }, { usedImages: null }],
    },
    { $inc: { usedImages: 1 } }
  );
  return taken.modifiedCount === 1;
}

/** Gives the image back when making it failed. */
export async function releaseImage(userId: string) {
  await User.updateOne(
    { _id: userId, usedImages: { $gt: 0 } },
    { $inc: { usedImages: -1 } }
  );
}
