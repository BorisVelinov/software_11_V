"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";

import { buttonVariants } from "@/components/ui/button";
import { MAX_PHOTO_BYTES, uploadPhoto } from "@/lib/supabase/upload";
import { cn } from "@/lib/utils";

interface Props {
  uid: string;
  prefix: string;
  label: string;
  onUploaded: (url: string) => void;
}

export function PhotoInput({ uid, prefix, label, onUploaded }: Props) {
  const t = useTranslations("profile");
  const common = useTranslations("common");
  const id = useId();
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES) {
      toast.error(t("photoTooBig"));
      return;
    }
    setBusy(true);
    try {
      onUploaded(await uploadPhoto(uid, file, prefix));
    } catch {
      toast.error(common("error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <input
        id={id}
        type="file"
        accept="image/*"
        className="peer sr-only"
        disabled={busy}
        onChange={(event) => void upload(event.target.files?.[0])}
      />
      <label
        htmlFor={id}
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
          busy && "opacity-50",
        )}
      >
        <Upload />
        {busy ? common("loading") : label}
      </label>
    </div>
  );
}
