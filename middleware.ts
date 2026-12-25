import { NextRequest, NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "./env";

const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN,
  retry: false, // Retrying a limiter that is down would keep every customer waiting.
});

const ratelimit = new Ratelimit({
  redis: redis,
  limiter: Ratelimit.slidingWindow(5, "60 s"),
  timeout: 1000,
});

export default async function middleware(request: NextRequest) {
  const ip = request.ip ?? "127.0.0.1";
  let allowed = true;
  try {
    allowed = (await ratelimit.limit(ip)).success;
  } catch (error) {
    // The plan limits still hold, so a rate limiter that is down shouldn't take the site with it.
    console.error("Rate limiter is unavailable:", error);
  }
  if (allowed) return NextResponse.next();
  const message = "Too many requests. Please wait a minute and try again.";
  return NextResponse.json({ code: "slow_down", message, error: message }, { status: 429 });
}

export const config = {
  // just fucking rate limit anything you feel like rn!
  matcher: [
    "/api/auth/signin/email",
    "/api/image-upload",
    "/api/generate",
  ],
};
