"use client";

import { useEffect, useState } from "react";

/* Evento no tipado en lib.dom: sólo Chromium lo implementa. */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "rm-install-dismissed";

function yaInstalada() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Banner "Instalar app". Chromium avisa con `beforeinstallprompt` cuando la PWA
 * cumple los criterios (HTTPS + manifest + iconos PNG + service worker); iOS no
 * implementa ese evento, así que a Safari se le muestran las instrucciones.
 */
export function InstallPwa() {
  const [evento, setEvento] = useState<BeforeInstallPromptEvent | null>(null);
  const [pistaIos, setPistaIos] = useState(false);
  const [oculto, setOculto] = useState(true);

  useEffect(() => {
    if (yaInstalada() || localStorage.getItem(DISMISS_KEY) === "1") return;

    const alPrompt = (e: Event) => {
      e.preventDefault(); // evita el mini-infobar y deja disparar el prompt cuando queramos
      setEvento(e as BeforeInstallPromptEvent);
      setOculto(false);
    };
    const alInstalar = () => setOculto(true);
    window.addEventListener("beforeinstallprompt", alPrompt);
    window.addEventListener("appinstalled", alInstalar);

    const ua = navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) {
      setPistaIos(true);
      setOculto(false);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", alPrompt);
      window.removeEventListener("appinstalled", alInstalar);
    };
  }, []);

  if (oculto) return null;

  const descartar = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setOculto(true);
  };

  const instalar = async () => {
    if (!evento) return;
    await evento.prompt();
    await evento.userChoice;
    setEvento(null);
    setOculto(true);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[1000] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-brand px-4 py-3 text-white shadow-[0_8px_28px_rgba(28,43,42,0.28)]">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 text-xl">
          ➕
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-semibold leading-tight">
            Instala Red Médicos
          </p>
          <p className="truncate text-xs text-white/80">
            {pistaIos
              ? "Toca Compartir ⬆︎ y luego «Añadir a pantalla de inicio»"
              : "Acceso directo, sin pasar por el navegador"}
          </p>
        </div>
        {!pistaIos && (
          <button
            onClick={instalar}
            className="shrink-0 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-brand active:scale-95"
          >
            Instalar
          </button>
        )}
        <button
          onClick={descartar}
          aria-label="Descartar"
          className="shrink-0 px-1 text-lg text-white/70"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
