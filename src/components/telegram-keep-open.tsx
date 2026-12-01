"use client";

import Script from "next/script";
import { useSyncExternalStore } from "react";

/** Set by /tg; the Telegram SDK is only loaded inside the Mini App. */
export const TG_FLAG = "tg-mini-app";

interface TelegramWebApp {
  expand: () => void;
  disableVerticalSwipes?: () => void;
  isVersionAtLeast?: (v: string) => boolean;
}

/**
 * Inside the Telegram Mini App a downward swipe at the top of a list used to
 * pull the app down and close it. Swipes now only scroll; the app closes with ✕.
 */
export function keepTelegramOpen() {
  const app = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
  if (!app) return;
  app.expand();
  if (app.isVersionAtLeast?.("7.7")) app.disableVerticalSwipes?.();
}

const inMiniApp = () => {
  try {
    return sessionStorage.getItem(TG_FLAG) === "1";
  } catch {
    return false;
  }
};

export function TelegramKeepOpen() {
  const on = useSyncExternalStore(
    () => () => {},
    inMiniApp,
    () => false,
  );
  return on ? <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onReady={keepTelegramOpen} /> : null;
}
