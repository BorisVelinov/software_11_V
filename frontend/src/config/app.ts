export const appConfig = {
  name: "ПътУвай",
  description: "Споделени пътувания из цяла България: намери превоз или сподели разходите.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  themeColor: "#0f766e",
  timeZone: "Europe/Sofia",
  contactEmail: "contact@example.com",
} as const;

/** Граници на България: [запад, юг, изток, север]. */
export const BULGARIA_BOUNDS: [number, number, number, number] = [22.36, 41.23, 28.61, 44.22];
