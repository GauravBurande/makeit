import { GoogleGenerativeAI } from "@google/generative-ai";
import { colorSchemes } from "@/helpers/constants";
import { env } from "@/env";

// Google retires image models about once a year. When one is gone we move on to the next.
// Dates: https://ai.google.dev/gemini-api/docs/deprecations
export const IMAGE_MODELS = [
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
];

export interface DesignRequest {
  prompt?: string;
  negativePrompt?: string;
  style?: string;
  roomType?: string;
  color?: string;
  material?: string;
}

export function buildPrompt(r: DesignRequest): string {
  const colors = colorSchemes.find((c) => c.name === r.color)?.colors;
  return [
    "Redesign the interior of the room in this photo and return one photorealistic image.",
    "Keep the camera angle, walls, windows, doors and ceiling exactly where they are. If the room is empty, furnish it.",
    r.roomType && `The room is a ${r.roomType}.`,
    r.style && `Use a ${r.style} style.`,
    r.color &&
      `Use the ${r.color} color palette${
        colors ? ` (${colors.join(", ")})` : ""
      }.`,
    r.material && `Feature ${r.material} as a main material.`,
    r.prompt && `The customer asks for: ${r.prompt}`,
    r.negativePrompt && `Avoid: ${r.negativePrompt}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const isRetired = (error: unknown) =>
  (error as { status?: number })?.status === 404;

export async function designRoom(
  request: DesignRequest,
  photo: { data: Buffer; mimeType: string }
): Promise<{ data: Buffer; mimeType: string } | null> {
  const ai = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  const input = [
    buildPrompt(request),
    {
      inlineData: {
        data: photo.data.toString("base64"),
        mimeType: photo.mimeType,
      },
    },
  ];
  for (let i = 0; ; i++) {
    try {
      const { response } = await ai
        .getGenerativeModel({ model: IMAGE_MODELS[i] }, { timeout: 55_000 })
        .generateContent(input);
      const image = response.candidates?.[0]?.content?.parts?.find(
        (part) => part.inlineData
      )?.inlineData;
      return image
        ? { data: Buffer.from(image.data, "base64"), mimeType: image.mimeType }
        : null;
    } catch (error) {
      if (!isRetired(error) || i === IMAGE_MODELS.length - 1) throw error;
      console.error(`${IMAGE_MODELS[i]} is no longer available, trying the next model`);
    }
  }
}
