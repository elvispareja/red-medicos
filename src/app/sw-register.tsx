"use client";

import { useEffect } from "react";

/* Registra el service worker mínimo que habilita "instalar app" en Android. */
export function SwRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
