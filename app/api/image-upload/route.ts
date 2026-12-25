import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { uploadImageFileAndReturnUrl } from "@/lib/r2";
import { currentUserId } from "@/lib/session";
import { FREE_UPLOADS } from "@/lib/plans";
import connectMongo from "@/lib/mongoose";
import BeforeImage from "@/models/BeforeImages";
import User from "@/models/User";

const MAX_FILE_SIZE = 4 * 1024 * 1024; // The host refuses requests over 4.5MB.

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return fail(401, "Please sign in first.");
  try {
    if (!(await connectMongo())) return fail(503, "Please try again soon.");
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return fail(400, "No file uploaded");
    if (file.size > MAX_FILE_SIZE) {
      return fail(400, "File is too large. Maximum size is 4MB.");
    }

    const user = await User.findById(userId);
    if (!user) return fail(404, "User not found");
    if (!user.hasAccess && (user.uploadedImage ?? 0) >= FREE_UPLOADS) {
      return fail(402, `Free accounts can upload ${FREE_UPLOADS} photos. Upgrade to add more.`);
    }
    if (user.hasAccess && user.storageLimit && (user.storageUsed ?? 0) >= user.storageLimit) {
      return fail(402, "Your storage is full. Upgrade to add more.");
    }

    let photo: Buffer;
    try {
      // rotate() applies the phone's orientation, which is otherwise lost and leaves rooms sideways.
      photo = await sharp(Buffer.from(await file.arrayBuffer()))
        .rotate()
        .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 90 })
        .toBuffer();
    } catch {
      return fail(400, "That file isn't a photo we can read. Use JPG, PNG or WebP.");
    }

    const name = `${userId}/${randomUUID()}.jpeg`;
    const fileUrl = await uploadImageFileAndReturnUrl(
      new File([new Uint8Array(photo)], name, { type: "image/jpeg" }),
      name
    );
    const sizeInKB = photo.length / 1024;
    await BeforeImage.create({ userId, imageUrl: fileUrl });
    const updated = await User.findByIdAndUpdate(
      userId,
      { $inc: { uploadedImage: 1, storageUsed: sizeInKB } },
      { new: true }
    );
    return NextResponse.json({
      fileUrl,
      updatedStorageUsed: updated?.storageUsed ?? 0,
    });
  } catch (error) {
    console.error("Error handling file upload:", error);
    return fail(500, "Failed to upload file");
  }
}
