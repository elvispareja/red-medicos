"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

/* Evento no tipado en lib.dom: sólo Chromium lo implementa. */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "rm-install-dismissed";

/**
 * Estado que no vive en React: si ya está instalada, si el usuario descartó el
 * banner y si el navegador es iOS. Se lee con useSyncExternalStore en vez de un
 * setState dentro de un efecto: así no hay render en cascada y el servidor
 * renderiza "oculto" sin desajustar la hidratación.
 */
type Estado = "oculto" | "ios" | "listo";

function suscribir(alCambiar: () => void) {
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", alCambiar);
  window.addEventListener("appinstalled", alCambiar);
  window.addEventListener("storage", alCambiar);
  return () => {
    mq.removeEventListener("change", alCambiar);
    window.removeEventListener("appinstalled", alCambiar);
    window.removeEventListener("storage", alCambiar);
  };
}

function leer(): Estado {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "oculto";
  try {
    if (localStorage.getItem(DISMISS_KEY) === "1") return "oculto";
  } catch {
    /* modo privado: se muestra igualmente */
  }
  const ua = navigator.userAgent;
  const esIos = /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return esIos ? "ios" : "listo";
}

/**
 * Banner "Instalar app". Chromium avisa con `beforeinstallprompt` cuando la PWA
 * cumple los criterios (HTTPS + manifest + iconos PNG + service worker); iOS no
 * implementa ese evento, así que a Safari se le muestran las instrucciones.
 */
export function InstallPwa() {
  const estado = useSyncExternalStore(suscribir, leer, () => "oculto" as Estado);
  const [descartado, setDescartado] = useState(false);
  const [evento, setEvento] = useState<BeforeInstallPromptEvent | null>(null);

  // Sólo se suscribe cuando el banner puede llegar a mostrarse.
  const capturar = useCallback((nodo: HTMLDivElement | null) => {
    if (!nodo) return;
    const alPrompt = (e: Event) => {
      e.preventDefault(); // evita el mini-infobar y dispara el prompt cuando queramos
      setEvento(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", alPrompt);
    return () => window.removeEventListener("beforeinstallprompt", alPrompt);
  }, []);

  const pistaIos = estado === "ios";
  if (estado === "oculto" || descartado) return null;
  // En Chromium no hay nada que ofrecer hasta que el navegador avise.
  if (!pistaIos && !evento) return <div ref={capturar} hidden />;

  const descartar = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* modo privado: se descarta sólo en esta sesión */
    }
    setDescartado(true);
  };

  const instalar = async () => {
    if (!evento) return;
    await evento.prompt();
    await evento.userChoice;
    setEvento(null);
    setDescartado(true);
  };

  return (
    <div
      ref={capturar}
      className="fixed inset-x-0 bottom-0 z-[1000] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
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
