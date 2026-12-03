"use client";

import Script from "next/script";
import { useEffect, useSyncExternalStore } from "react";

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

/**
 * iPhone: Telegram still pulls the app down when the page is at its very top. With the `tg-app` class the page
 * does not scroll (see globals.css), only #app-scroll does, and a touch never starts with it at the exact top
 * or bottom edge, so the pull is taken by the box and never reaches Telegram. Older Telegram versions without
 * disableVerticalSwipes are covered by the same trick.
 */
function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.classList.add("tg-app");
    const box = document.getElementById("app-scroll");
    const nudge = () => {
      if (!box || box.scrollHeight <= box.clientHeight + 2) return;
      if (box.scrollTop <= 0) box.scrollTop = 1;
      else if (box.scrollTop + box.clientHeight >= box.scrollHeight) box.scrollTop = box.scrollHeight - box.clientHeight - 1;
    };
    box?.addEventListener("touchstart", nudge, { passive: true });
    return () => {
      root.classList.remove("tg-app");
      box?.removeEventListener("touchstart", nudge);
    };
  }, [on]);
}

export function TelegramKeepOpen() {
  const on = useSyncExternalStore(
    () => () => {},
    inMiniApp,
    () => false,
  );
  useScrollLock(on);
  return on ? <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onReady={keepTelegramOpen} /> : null;
}
