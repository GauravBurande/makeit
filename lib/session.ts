import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/next-auth";

/** The signed-in person's id, from their session. Never take an id from the request itself. */
export async function currentUserId(): Promise<string | null> {
  // @ts-ignore
  const session: any = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}
