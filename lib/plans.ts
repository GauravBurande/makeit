// Plan limits and dates. No database or network here, so both the server and the browser can use it.
export const planLimits = {
  Personal: { imageLimit: 250, storageLimit: 1 * 1024 * 1024 }, // 1GB in KB
  Pro: { imageLimit: 1000, storageLimit: 5 * 1024 * 1024 }, // 5GB in KB
  Premium: { imageLimit: 5000, storageLimit: 25 * 1024 * 1024 }, // 25GB in KB
};
export type PlanName = keyof typeof planLimits;

export const FREE_IMAGES = 5;
export const FREE_UPLOADS = 5;

interface Allowance {
  hasAccess?: boolean;
  plan?: string;
  imageLimit?: number;
}

/** How many images this person may make: their plan's number, or the free images. */
export function imageAllowance(user: Allowance): number {
  if (!user.hasAccess) return FREE_IMAGES;
  return user.imageLimit ?? planLimits[user.plan as PlanName]?.imageLimit ?? 0;
}

/** Subscription states that keep a paid plan working. Stripe is still retrying the card while "past_due". */
export const givesAccess = (status: string) =>
  ["active", "trialing", "past_due"].includes(status);

/** The next monthly reset after `now`, counted from `start`. Jan 31 becomes Feb 28, then Mar 31. */
export function nextMonthlyReset(start: Date, now: Date): Date {
  for (let months = 1; ; months++) {
    const date = new Date(start);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months);
    const lastDay = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)
    ).getUTCDate();
    date.setUTCDate(Math.min(start.getUTCDate(), lastDay));
    if (date > now) return date;
  }
}
