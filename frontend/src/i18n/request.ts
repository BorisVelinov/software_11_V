import { getRequestConfig } from "next-intl/server";

import { appConfig } from "@/config/app";

export default getRequestConfig(async () => ({
  locale: "bg",
  timeZone: appConfig.timeZone,
  messages: (await import("../../messages/bg.json")).default,
}));
