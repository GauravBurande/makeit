import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { deleteImages, uploadImageFileAndReturnUrl } from "@/lib/r2";
import { designRoom } from "@/lib/interior-ai";
import { fetchPhoto, PhotoError } from "@/lib/room-photo";
import { currentUserId } from "@/lib/session";
import { releaseImage, reserveImage } from "@/lib/usage";
import connectMongo from "@/lib/mongoose";
import InteriorImage from "@/models/InteriorImage";
import User from "@/models/User";

export const maxDuration = 60;

const fail = (status: number, code: string, message: string) =>
  NextResponse.json({ code, message }, { status });

const FAILED = "We couldn't make this design. It wasn't counted, so please try again.";

export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) return fail(401, "unauthorized", "Please sign in first.");
  if (!(await connectMongo())) {
    return fail(503, "unavailable", "MakeIt is having trouble. Please try again soon.");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "invalid_request", "The form could not be read.");
  }
  const text = (name: string) =>
    String(form.get(name) ?? "").trim().slice(0, 3900);
  const design = {
    prompt: text("prompt"),
    negativePrompt: text("negativePrompt"),
    style: text("style"),
    roomType: text("roomType"),
    color: text("color"),
    material: text("material"),
  };
  const imageUrl = text("imageUrl");
  if (!imageUrl) return fail(400, "no_image", "Please add a photo of your room.");

  let reserved = false;
  let afterImage = "";
  try {
    const photo = await fetchPhoto(imageUrl);
    reserved = await reserveImage(userId);
    if (!reserved) {
      return fail(
        402,
        "limit_reached",
        "You've used all the images in your plan. Upgrade to make more."
      );
    }

    const result = await designRoom(design, photo);
    if (!result) {
      await releaseImage(userId);
      return fail(502, "no_image_made", FAILED);
    }

    const type = result.mimeType.split("/")[1] ?? "png";
    const name = `${userId}/${randomUUID()}.${type}`;
    const file = new File([new Uint8Array(result.data)], name, {
      type: result.mimeType,
    });
    afterImage = await uploadImageFileAndReturnUrl(file, name);
    const sizeInKB = Math.round(result.data.length / 1024);

    const image = await InteriorImage.create({
      ...design,
      userId,
      beforeImage: imageUrl,
      afterImage,
      afterImageSize: sizeInKB,
      status: "completed",
    });
    await User.updateOne(
      { _id: userId },
      {
        $push: { interiorImages: { imageId: image._id, imageUrl: afterImage } },
        $inc: { storageUsed: sizeInKB },
      }
    );
    return NextResponse.json(
      { imageUrl: afterImage, id: image._id },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof PhotoError) return fail(400, "bad_photo", error.message);
    console.error("Making a design failed:", error);
    if (reserved) await releaseImage(userId).catch(console.error);
    if (afterImage) await deleteImages([afterImage]).catch(console.error);
    if ((error as { status?: number })?.status === 429) {
      return fail(429, "busy", "MakeIt is busy right now. Please try again in a minute.");
    }
    return fail(502, "failed", FAILED);
  }
}
