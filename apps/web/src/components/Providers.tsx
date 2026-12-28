"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { t, type MessageKey, type UiLang } from "@/lib/i18n";

interface ViewerInfo {
  name: string;
  email: string;
  role: "admin" | "member" | "auditor";
  simulated: boolean;
}

interface AppState {
  lang: UiLang;
  setLang: (lang: UiLang) => void;
  theme: "dark" | "light";
  setTheme: (theme: "dark" | "light") => void;
  viewer: ViewerInfo | null;
  tr: (key: MessageKey) => string;
}

const Ctx = createContext<AppState | null>(null);

export function Providers({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<UiLang>("zh-TW");
  const [theme, setThemeState] = useState<"dark" | "light">("dark");
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);

  useEffect(() => {
    const storedLang = (localStorage.getItem("stypeless-lang") || localStorage.getItem("vf-lang")) as UiLang | null;
    const storedTheme = (localStorage.getItem("stypeless-theme") || localStorage.getItem("vf-theme")) as "dark" | "light" | null;
    if (storedLang === "zh-TW" || storedLang === "en" || storedLang === "ja" || storedLang === "vi") setLangState(storedLang);
    if (storedTheme) setThemeState(storedTheme);
    fetch("/api/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setViewer(data))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
  }, [theme, lang]);

  const value = useMemo<AppState>(
    () => ({
      lang,
      setLang: (next) => {
        setLangState(next);
        localStorage.setItem("stypeless-lang", next);
      },
      theme,
      setTheme: (next) => {
        setThemeState(next);
        localStorage.setItem("stypeless-theme", next);
      },
      viewer,
      tr: (key) => t(lang, key),
    }),
    [lang, theme, viewer],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used within Providers");
  return ctx;
}
