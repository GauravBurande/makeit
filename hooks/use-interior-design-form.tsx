import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as z from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useRouter } from "next/navigation";
import { useToast } from "./use-toast";
import { PlainUser } from "@/helpers/types";
import { ToastAction } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { getUserForPolling } from "@/app/actions";
import { sleep } from "@/helpers/utils";
import { FREE_IMAGES, FREE_UPLOADS, imageAllowance } from "@/lib/plans";

const LOCALSTORAGE_FORM_KEY = "roomDesignForm";
const MAX_FILE_SIZE = 4 * 1024 * 1024; // The host refuses more than 4.5MB

const FormSchema = z.object({
  beforeImage: z
    .string()
    .refine(
      (val) =>
        val.startsWith("https://"),
      {
        message: "Add a photo of your room, or paste an https image link",
      }
    ),
  prompt: z.string().max(3900),
  negativePrompt: z.string().max(3900).optional(),
  style: z.string().optional(),
  roomType: z.string().optional(),
  color: z.string().optional(),
  material: z.string().optional(),
});

type TFormSchema = z.infer<typeof FormSchema>;

export const useInteriorDesignForm = (user: PlainUser) => {
  const [isLoading, setIsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [predictions, setPredictions] = useState<string[]>([]);
  const predictionsRef = useRef<string[]>([]);
  const { toast } = useToast();
  const router = useRouter();

  const defaultValues = {
    beforeImage: "",
    prompt: "",
    negativePrompt: "",
    style: "",
    roomType: "",
    color: "",
    material: "",
  };

  const form = useForm({
    resolver: zodResolver(FormSchema),
    defaultValues,
  });

  useEffect(() => {
    const storedData = localStorage.getItem(LOCALSTORAGE_FORM_KEY);
    if (storedData) {
      const parsedData = JSON.parse(storedData);
      Object.keys(parsedData).forEach((key) => {
        form.setValue(key as any, parsedData[key]);
      });
      if (parsedData.beforeImage) {
        setPreview(parsedData.beforeImage);
      }
    }
  }, [form]);

  useEffect(() => {
    const subscription = form.watch((value) => {
      localStorage.setItem(LOCALSTORAGE_FORM_KEY, JSON.stringify(value));
    });
    return () => subscription.unsubscribe();
  }, [form.watch, form]);

  const PredictionLimits: any = useMemo(
    () => ({
      Personal: 4,
      Pro: 8, // keep it to 8, 2 is just for testing
      Premium: 16,
    }),
    []
  );

  const updateLoadingState = useCallback(
    (userData: any) => {
      const userPlan = userData.plan || "Personal";
      const limit = PredictionLimits[userPlan] || PredictionLimits.Personal;
      setIsLoading(predictions.length >= limit);
    },
    [predictions, PredictionLimits]
  );

  const polling = useCallback(async () => {
    console.log("Polling started");
    console.log("Initial 7s sleep completed");

    let totalAttempts = 0;
    const MAX_ATTEMPTS = 20;
    let sleepCount = 1000;

    const checkImages = async () => {
      while (
        predictionsRef.current.length > 0 &&
        totalAttempts < MAX_ATTEMPTS
      ) {
        totalAttempts++;
        console.log(
          `Attempt ${totalAttempts}: Checking user images. Remaining predictions: ${predictionsRef.current.length}`
        );
        console.log(`Current sleep duration: ${sleepCount}ms`);

        try {
          const { user: userData } = (await getUserForPolling()) as {
            user: PlainUser;
          };

          if (!userData || !userData.interiorImages) {
            console.log(
              "User data or interior images not available. Waiting..."
            );
            await sleep(sleepCount);
            sleepCount = Math.min(sleepCount * 2, 30000);
            continue;
          }

          const pendingImages = userData.interiorImages.filter(
            (obj) =>
              obj.imageUrl === "" &&
              predictionsRef.current.includes(obj.imageId)
          );

          if (pendingImages.length > 0) {
            console.log(
              `${pendingImages.length} images still pending. Waiting...`
            );
            await sleep(sleepCount);
            sleepCount = Math.min(sleepCount * 2, 30000);
          } else {
            const processedImageIds = userData.interiorImages
              .filter(
                (obj) =>
                  obj.imageUrl !== "" &&
                  predictionsRef.current.includes(obj.imageId)
              )
              .map((obj) => obj.imageId);

            if (processedImageIds.length > 0) {
              predictionsRef.current = predictionsRef.current.filter(
                (pred: any) => !processedImageIds.includes(pred)
              );
              setPredictions(predictionsRef.current);

              console.log(
                `Processed ${processedImageIds.length} images. ${predictionsRef.current.length} predictions remaining.`
              );
              sleepCount = 1000;
              totalAttempts = 0;
              updateLoadingState(userData);
              router.refresh();
            } else {
              console.log("No new images processed in this attempt.");
              sleepCount = Math.min(sleepCount * 2, 30000);
            }
          }
        } catch (error) {
          console.error("Error during polling:", error);
          await sleep(sleepCount);
          sleepCount = Math.min(sleepCount * 2, 30000);
        }
      }

      if (totalAttempts >= MAX_ATTEMPTS) {
        console.log("Max attempts reached. Stopping polling.");
      }
    };

    await checkImages();
    console.log("Polling completed");
  }, [updateLoadingState, router]);

  const onSubmit = async (data: TFormSchema) => {
    if (isLoading) return;

    const errorToast = (message: string) => {
      toast({
        title: "Time to upgrade?",
        description: message,
        variant: "destructive",
        action: (
          <a href="/studio#upgrade">
            <ToastAction className="border-none" altText="Upgrade">
              <Button variant="default">Upgrade</Button>
            </ToastAction>
          </a>
        ),
      });
    };

    const userPlan = user.plan || "Personal";
    const predictionLimit =
      PredictionLimits[userPlan] || PredictionLimits.Personal;

    if (predictions.length >= predictionLimit) {
      errorToast(
        `You've reached the maximum number of predictions for your ${userPlan} plan. Please wait for some predictions to complete or upgrade your plan.`
      );
      return;
    }

    if ((user.usedImages ?? 0) >= imageAllowance(user)) {
      errorToast(
        user.hasAccess
          ? "You've used all the images in your plan. Upgrade to make more."
          : `You've used your ${FREE_IMAGES} free images. Upgrade to make more.`
      );
      return;
    }
    if (user.hasAccess && user.storageLimit <= user.storageUsed) {
      errorToast("Your storage is full. Upgrade to add more.");
      return;
    }

    setIsLoading(true);

    const {
      beforeImage,
      prompt,
      negativePrompt,
      style,
      roomType,
      color,
      material,
    } = data;

    try {
      const formData = new FormData();
      const fields = { prompt, negativePrompt, style, roomType, color, material };
      Object.entries(fields).forEach(([k, v]) => formData.append(k, v || ""));
      formData.append("imageUrl", beforeImage);
      const response = await fetch("/api/generate", {
        method: "POST",
        body: formData,
      });
      const respData = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 402) {
          errorToast(respData.message);
          return;
        }
        toast({
          variant: "destructive",
          title: "No design was made",
          description:
            respData.message || "Something went wrong. Please try again.",
        });
        return;
      }
      form.reset({
        ...defaultValues,
        beforeImage: form.getValues("beforeImage"),
        prompt: form.getValues("prompt"),
      });
      router.refresh();
      toast({
        title: "Image generated!",
        description: "Your AI interior image is ready.",
      });
      return;
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: error.name,
        description: error.message,
      });
    } finally {
      localStorage.removeItem(LOCALSTORAGE_FORM_KEY);
      setIsLoading(false);
    }
  };

  const handleFile = async (file: File) => {
    if (file.size > MAX_FILE_SIZE) {
      toast({
        variant: "destructive",
        title: "Image File is too large",
        description: "Maximum image file size is 4MB.",
      });
      return;
    }

    // Free tier: limit uploads to 5 images if user has no plan, using uploadedImage field
    if (!user.hasAccess && (user.uploadedImage ?? 0) >= FREE_UPLOADS) {
      toast({
        variant: "destructive",
        title: "Image Upload Limit Reached",
        description:
          `Free accounts can upload ${FREE_UPLOADS} photos. Upgrade to add more.`,
      });
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/image-upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const { error } = await response.json().catch(() => ({ error: "" }));
        throw new Error(error || "Failed to upload image. Please try again.");
      }

      const data = await response.json();
      const fileUrl = data.fileUrl;

      if (!fileUrl) {
        throw new Error("No file URL returned from server");
      }

      setPreview(fileUrl);
      form.setValue("beforeImage", fileUrl);

      // Increment uploadedImage for free users (no plan), fallback for the db field being undefined
      if (!user.plan && user.uploadedImage !== undefined) {
        user.uploadedImage = (user.uploadedImage || 0) + 1;
      }

      toast({
        title: "Done!",
        description: "Image uploaded successfully!",
      });
    } catch (error) {
      console.error("Error uploading file:", error);
      toast({
        variant: "destructive",
        title: "Image Upload failed",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setUploading(false);
    }
  };

  const clearImageInput = () => {
    form.setValue("beforeImage", "");
    setPreview(null);
  };

  const handlePreviousImageSelect = (imageUrl: string) => {
    setPreview(imageUrl);
    form.setValue("beforeImage", imageUrl);
  };

  return {
    form,
    isLoading,
    uploading,
    preview,
    predictions,
    setPreview,
    onSubmit,
    handleFile,
    clearImageInput,
    handlePreviousImageSelect,
  };
};
