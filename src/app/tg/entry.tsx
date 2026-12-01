"use client";

import Script from "next/script";
import { useState } from "react";
import { telegramSignIn } from "@/app/actions";
import { keepTelegramOpen, TG_FLAG } from "@/components/telegram-keep-open";

interface TelegramWebApp {
  initData: string;
  ready: () => void;
  expand: () => void;
}

export function TelegramEntry() {
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    const app = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
    // Opened in an ordinary browser: there is nothing signed by Telegram, use the password page.
    if (!app?.initData) return window.location.replace("/login");
    app.ready();
    keepTelegramOpen();
    try {
      sessionStorage.setItem(TG_FLAG, "1");
    } catch {}
    const res = await telegramSignIn(app.initData).catch(() => ({ ok: false, error: "Server bilan aloqa boʻlmadi. Qayta urinib koʻring." }));
    if (res.ok) window.location.replace("/");
    else setError(res.error ?? "Kirib boʻlmadi");
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onReady={() => void start()} onError={() => setError("Telegram bilan aloqa boʻlmadi. Internetni tekshirib, qayta oching.")} />
      {error ? (
        <>
          <p className="max-w-sm text-sm">{error}</p>
          <a href="/login" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white">
            Parol bilan kirish
          </a>
        </>
      ) : (
        <p className="text-sm text-muted">Kirilmoqda…</p>
      )}
    </div>
  );
}
