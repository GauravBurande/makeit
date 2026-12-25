"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { signIn } from "next-auth/react";
import configs from "@/config";
import { useState, useEffect } from "react";
import { IconGoogle, IconSpinner } from "./icons";
import { Key } from "lucide-react";

type UserAuthFormProps = React.HTMLAttributes<HTMLDivElement>;

export function UserAuthForm({ className, ...props }: UserAuthFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [lastUsedMethod, setLastUsedMethod] = useState<string | null>(null);
  const [callbackUrl, setCallbackUrl] = useState(configs.auth.callbackUrl);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const callbackUrlParam = searchParams.get("callbackurl");
    if (callbackUrlParam) {
      setCallbackUrl(decodeURIComponent(callbackUrlParam));
    }

    const storedMethod = localStorage.getItem("lastUsedSignInMethod");
    if (storedMethod) {
      setLastUsedMethod(storedMethod);
    }
  }, []);

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    localStorage.setItem("lastUsedSignInMethod", "google");
    await signIn("google", { callbackUrl });
    setIsLoading(false);
  };

  const LastUsedTag = () => (
    <div className="absolute bg-black/20 p-1 rounded-md left-24 sm:-left-1 top-1/2 -translate-x-full -translate-y-1/2 pr-2 flex items-center">
      <Key className="h-4 w-4 mr-1" />
      <span className="text-xs">Last used</span>
    </div>
  );

  return (
    <section className={cn("grid gap-6", className)} {...props}>
      <div className="relative">
        {lastUsedMethod === "google" && <LastUsedTag />}
        <Button
          onClick={handleGoogleSignIn}
          variant="outline"
          type="button"
          disabled={isLoading}
          className="w-full"
        >
          {isLoading ? (
            <IconSpinner className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <IconGoogle className="mr-2 h-4 w-4" />
          )}{" "}
          Continue with Google
        </Button>
      </div>
    </section>
  );
}
