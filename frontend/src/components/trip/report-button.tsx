"use client";

import { useMutation } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/overlay";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";

export function ReportButton({ type, id }: { type: "user" | "trip"; id: string }) {
  const t = useTranslations("report");
  const trip = useTranslations("trip");
  const router = useRouter();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const send = useMutation({
    mutationFn: () =>
      api("reports", { method: "POST", body: { targetType: type, targetId: id, reason } }),
    onSuccess: () => {
      setOpen(false);
      setReason("");
      setSubmitted(false);
      toast.success(t("sent"));
    },
  });
  const short = reason.trim().length < 5;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => (me ? setOpen(true) : router.push("/login"))}
      >
        <Flag />
        {trip("report")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t("title")}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitted(true);
            if (!short) send.mutate();
          }}
          className="space-y-3"
        >
          <Field label={t("reason")} error={submitted && short ? t("tooShort") : undefined}>
            {(f) => (
              <Textarea {...f} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
          <Button type="submit" disabled={send.isPending}>
            {t("send")}
          </Button>
        </form>
      </Dialog>
    </>
  );
}
