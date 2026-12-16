"use client";

import { MessageCircle, UserCheck, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useOpenChat } from "@/components/chat/use-open-chat";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlay";
import type { Schemas } from "@/lib/api-client";

import { useFriendAction } from "./use-friends";

interface Props {
  userId: string;
  name: string;
  state: Schemas["FriendshipState"];
}

/** Бутоните според това докъде е стигнало приятелството. */
export function FriendActions({ userId, name, state }: Props) {
  const t = useTranslations("friends");
  const common = useTranslations("common");
  const action = useFriendAction();
  const openChat = useOpenChat();
  const [confirm, setConfirm] = useState(false);
  const run = (method: "POST" | "DELETE") => action.mutate({ userId, method });

  if (state === "none") {
    return (
      <Button size="sm" disabled={action.isPending} onClick={() => run("POST")}>
        <UserPlus />
        {t("add")}
      </Button>
    );
  }
  if (state === "outgoing") {
    return (
      <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => run("DELETE")}>
        {t("withdraw")}
      </Button>
    );
  }
  if (state === "incoming") {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={action.isPending} onClick={() => run("POST")}>
          <UserCheck />
          {t("accept")}
        </Button>
        <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => run("DELETE")}>
          {t("decline")}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={openChat.isPending}
        onClick={() => openChat.mutate({ type: "friend", otherUserId: userId })}
      >
        <MessageCircle />
        {t("write")}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
        {t("remove")}
      </Button>
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("removeTitle", { name })}
        description={t("removeHint")}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            {common("cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={action.isPending}
            onClick={() => {
              run("DELETE");
              setConfirm(false);
            }}
          >
            {t("remove")}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
