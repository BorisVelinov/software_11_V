import { appIcon } from "@/components/layout/app-icon";

export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }];
}

export async function GET(_: Request, context: { params: Promise<{ size: string }> }) {
  const { size } = await context.params;
  return appIcon(size === "512" ? 512 : 192);
}
