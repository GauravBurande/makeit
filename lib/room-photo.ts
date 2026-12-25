const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

export class PhotoError extends Error {}

/** Downloads a room photo from a link the customer gave us. Public https links only. */
export async function fetchPhoto(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new PhotoError("That image link isn't valid.");
  }
  const publicHost = /^(?!.*\.(local|internal|localhost)$)(?=.*[a-z])[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
  if (url.protocol !== "https:" || url.port || !publicHost.test(url.hostname)) {
    throw new PhotoError("Please use a public https image link.");
  }
  let res: Response;
  try {
    // A redirect could lead somewhere the check above would refuse.
    res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new PhotoError("We couldn't open that image link. Try uploading the photo.");
  }
  const mimeType = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!res.ok || !TYPES.includes(mimeType)) {
    await res.body?.cancel();
    throw new PhotoError("That link isn't a JPG, PNG or WebP image.");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body!.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new PhotoError("That image is too large. The most is 10MB.");
    }
    chunks.push(part.value);
  }
  return { data: Buffer.concat(chunks), mimeType };
}
