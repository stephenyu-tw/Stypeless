"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UI_LANGS } from "@/lib/i18n";
import { useApp } from "./Providers";

const LINKS = [
  ["/", "studio"],
  ["/rewrite", "rewrite"],
  ["/glossary", "glossary"],
  ["/history", "history"],
  ["/analytics", "analytics"],
  ["/admin", "admin"],
  ["/admin/audit", "audit"],
  ["/admin/router", "router"],
  ["/settings", "settings"],
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { tr, lang, setLang, theme, setTheme, viewer } = useApp();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <strong>{tr("product")}</strong>
          <span>{tr("tagline")}</span>
        </div>
        <nav className="nav">
          {LINKS.map(([href, key]) => (
            <Link key={href} href={href} className={pathname === href ? "active" : ""}>
              {tr(key)}
            </Link>
          ))}
        </nav>
        <div className="row">
          <select value={lang} onChange={(event) => setLang(event.target.value as typeof lang)} aria-label="language">
            {UI_LANGS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? tr("light") : tr("dark")}
          </button>
        </div>
        {viewer && (
          <div className="banner">
            {viewer.name} · {tr("role")}: {viewer.role}
            {viewer.simulated ? ` · ${tr("simulated")}` : ""}
          </div>
        )}
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
