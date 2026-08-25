"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* Chat en servicio (paciente ↔ profesional). Polling 3 s sobre
   /api/requests/:id/messages. El canal solo acepta mensajes mientras
   el servicio está activo (validado en servidor). */

type Msg = { id: string; autor_tipo: string; texto: string; created_at: string };

export function ChatPanel({
  requestId, autorTipo, titulo,
}: {
  requestId: string;
  autorTipo: "paciente" | "profesional";
  titulo?: string;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/requests/${requestId}/messages`);
    if (res.ok) setMsgs(await res.json());
  }, [requestId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs.length]);

  async function send() {
    const texto = text.trim();
    if (!texto || sending) return;
    setSending(true);
    setText("");
    await fetch(`/api/requests/${requestId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ autor_tipo: autorTipo, texto }),
    });
    setSending(false);
    load();
  }

  return (
    <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-sandline/70">
        <span className="text-sm font-semibold">💬 {titulo ?? "Chat del servicio"}</span>
        <span className="text-[11px] text-inkmuted">🔒 se cierra al finalizar</span>
      </div>
      <div ref={boxRef} className="h-52 overflow-y-auto px-4 py-3 flex flex-col gap-2 bg-sand/60">
        {msgs.length === 0 && (
          <p className="m-auto text-xs text-inkmuted/70 text-center">
            Coordina la llegada por aquí (piso, portón, referencia…)
          </p>
        )}
        {msgs.map((m) => {
          const own = m.autor_tipo === autorTipo;
          return (
            <div
              key={m.id}
              className={`max-w-[78%] px-3.5 py-2 text-sm leading-snug ${
                own
                  ? "self-end bg-brand text-white rounded-2xl rounded-br-md"
                  : "self-start bg-white border border-sandline rounded-2xl rounded-bl-md"
              }`}
            >
              {m.texto}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2 p-3 border-t border-sandline/70">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") send(); }}
          placeholder="Escribe un mensaje…"
          className="flex-1 rounded-full border border-sandline bg-sand/50 px-4 py-2.5 text-sm outline-none focus:border-brand"
        />
        <button
          onClick={send}
          disabled={sending || !text.trim()}
          className="w-11 h-11 rounded-full bg-brand text-white font-bold disabled:opacity-40"
        >
          ↑
        </button>
      </div>
    </div>
  );
}
