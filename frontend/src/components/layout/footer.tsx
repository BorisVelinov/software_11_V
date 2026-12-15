import Link from "next/link";
import { useTranslations } from "next-intl";

export function Footer() {
  const t = useTranslations("footer");
  const links = [
    ["/how-it-works", t("howItWorks")],
    ["/safety", t("safety")],
    ["/terms", t("terms")],
    ["/privacy", t("privacy")],
    ["/contacts", t("contacts")],
  ] as const;
  return (
    <footer className="border-t pb-20 md:pb-0">
      <nav className="mx-auto flex max-w-6xl flex-wrap gap-x-5 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
        {links.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-foreground">
            {label}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
