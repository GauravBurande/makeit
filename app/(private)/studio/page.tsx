import { InteriorDesignForm } from "@/components/studio/InteriorForm";
import { PricingDialog } from "@/components/pricing";
import ImageGallery from "@/components/studio/imageGallery";
import { getUser } from "@/lib/db";
import { redirect } from "next/navigation";

const Studio = async () => {
  const user = await getUser();
  if (!user) {
    redirect("/signin");
  }

  return (
    <main className="flex flex-col w-screen md:flex-row md:h-[calc(100vh-80px)] md:max-h-[calc(100vh-80px)]">
      <PricingDialog />
      <div className="w-full md:w-96 md:shrink-0">
        <InteriorDesignForm user={user} />
      </div>
      <div className="w-full md:w-auto md:min-w-0 md:flex-1 md:ml-2">
        <ImageGallery user={user} />
      </div>
    </main>
  );
};

export default Studio;
