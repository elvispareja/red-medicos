"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/* ============================================================================
   Backoffice — verificación de credenciales SENESCYT / ACESS.
   Un profesional sólo entra al matching cuando TODAS sus credenciales
   están aprobadas (regla implementada en la API).
   ========================================================================== */

type Credential = {
  id: string; tipo: string; numero: string | null;
  status: string; nota: string | null; archivo_url: string | null;
};
type Row = {
  professional_id: string; nombre: string; telefono: string;
  estado_verificacion: string; registro_senescyt: string | null;
  registro_acess: string | null; especialidad: string; icono: string;
  credenciales: Credential[];
};

const TIPO_LABEL: Record<string, string> = {
  cedula: "Cédula de identidad",
  titulo_senescyt: "Título registrado en SENESCYT",
  registro_acess: "Registro ACESS",
  certificado_colegio: "Certificado del colegio profesional",
};

export default function AdminApp() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/credentials");
    if (res.ok) setRows(await res.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  async function review(credentialId: string, decision: "aprobado" | "rechazado") {
    setBusy(credentialId);
    const nota =
      decision === "rechazado"
        ? window.prompt("Motivo del rechazo (visible para el profesional):") ?? ""
        : undefined;
    await fetch("/api/admin/credentials", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential_id: credentialId, decision, nota }),
    });
    setBusy(null);
    load();
  }

  const badge: Record<string, string> = {
    pendiente: "bg-amber-100 text-amber-800",
    en_revision: "bg-blue-100 text-blue-800",
    aprobado: "bg-emerald-100 text-emerald-800",
    rechazado: "bg-rose-100 text-rose-700",
    suspendido: "bg-slate-200 text-slate-600",
  };

  return (
    <main className="mx-auto max-w-3xl min-h-screen bg-white shadow-sm">
      <div className="sticky top-0 z-10 bg-slate-800 text-white px-4 py-3 flex items-center gap-3">
        <Link href="/" className="text-slate-400 hover:text-white">←</Link>
        <span className="font-semibold">Red Médicos · Backoffice de credenciales</span>
      </div>

      <div className="p-4 space-y-4">
        <p className="text-sm text-slate-500">
          Regla regulatoria: un profesional sólo recibe solicitudes cuando{" "}
          <b>todas</b> sus credenciales están aprobadas.
        </p>

        {rows.map((r) => (
          <div key={r.professional_id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="font-bold">{r.icono} {r.nombre}</div>
                <div className="text-xs text-slate-500">
                  {r.especialidad} · {r.telefono}
                  {r.registro_senescyt && ` · SENESCYT ${r.registro_senescyt}`}
                </div>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge[r.estado_verificacion]}`}>
                {r.estado_verificacion.replace("_", " ")}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {r.credenciales.filter(Boolean).map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-sm">
                    <div className="font-medium">{TIPO_LABEL[c.tipo] ?? c.tipo}</div>
                    <div className="text-xs text-slate-500">
                      {c.numero ?? "—"}
                      {c.nota && <span className="text-rose-600"> · {c.nota}</span>}
                    </div>
                  </div>
                  {c.status === "pendiente" ? (
                    <div className="flex gap-2">
                      <button
                        disabled={busy === c.id}
                        onClick={() => review(c.id, "rechazado")}
                        className="rounded-lg border border-rose-300 text-rose-600 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                      >
                        Rechazar
                      </button>
                      <button
                        disabled={busy === c.id}
                        onClick={() => review(c.id, "aprobado")}
                        className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                      >
                        Aprobar
                      </button>
                    </div>
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${badge[c.status]}`}>{c.status}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
