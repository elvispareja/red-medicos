"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { TrailMap } from "@/components/maps";

/* ============================================================================
   Backoffice Red Médicos — Dashboard · Operaciones · Profesionales ·
   Credenciales · Finanzas. MVP sin auth de admin (producción: sesión + rol).
   ========================================================================== */

type Tab = "dashboard" | "operaciones" | "profesionales" | "credenciales" | "finanzas";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: "📊" },
  { id: "operaciones", label: "Operaciones", icon: "🚑" },
  { id: "profesionales", label: "Profesionales", icon: "🧑‍⚕️" },
  { id: "credenciales", label: "Credenciales", icon: "🪪" },
  { id: "finanzas", label: "Finanzas", icon: "💳" },
];

export default function AdminApp() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [ok, setOk] = useState(false);
  useEffect(() => { if (requireRole("admin")) setOk(true); }, []);
  if (!ok) return null;
  return (
    <main className="min-h-screen bg-[#f6f4ef]">
      <div className="sticky top-0 z-20 bg-ink text-white">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center gap-3">
          <Link href="/" className="text-white/60 hover:text-white">←</Link>
          <span className="w-7 h-7 rounded-lg bg-white text-ink grid place-items-center font-display font-extrabold">+</span>
          <span className="font-semibold">Red Médicos · Backoffice</span>
          <span className="ml-auto text-xs text-white/50">MVP · sin auth de admin</span>
        </div>
        <div className="mx-auto max-w-6xl px-4 flex gap-1 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition ${
                tab === t.id
                  ? "border-white text-white"
                  : "border-transparent text-white/50 hover:text-white/80"
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-6xl p-4 md:p-6">
        {tab === "dashboard" && <Dashboard />}
        {tab === "operaciones" && <Operaciones />}
        {tab === "profesionales" && <Profesionales />}
        {tab === "credenciales" && <Credenciales />}
        {tab === "finanzas" && <Finanzas />}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------ helpers -- */
function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] ${className}`}>
      {children}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-inkmuted">{label}</div>
      <div className="font-display text-3xl font-bold tabular-nums mt-1">{value}</div>
      {sub && <div className="text-xs text-inkmuted mt-1">{sub}</div>}
    </Card>
  );
}

const ESTADO_BADGE: Record<string, string> = {
  publicada: "bg-amber-100 text-amber-800",
  asignada: "bg-brand-tint text-brand-dark",
  en_camino: "bg-coral-tint text-[#b33c2b]",
  en_atencion: "bg-coral-tint text-[#b33c2b]",
  completada: "bg-brand-tint text-brand-dark",
  calificada: "bg-brand-tint text-brand-dark",
  cancelada: "bg-sandline text-inkmuted",
  expirada: "bg-sandline text-inkmuted",
};

function fecha(d: string | null) {
  return d ? new Date(d).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" }) : "—";
}

/* ---------------------------------------------------------- Dashboard -- */
type Stats = {
  kpis: {
    solicitudes_hoy: number; activas: number; completadas: number;
    canceladas: number; expiradas: number; gmv: number; comision: number;
    pros_aprobados: number; pros_pendientes: number; pros_online: number;
    pacientes: number; rating: number | null;
  };
  porEspecialidad: { nombre: string; icono: string; solicitudes: number; gmv: number }[];
  eventos: { tipo: string; actor: string; created_at: string; codigo: string; icono: string }[];
};

function Dashboard() {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    const load = () => fetch("/api/admin/stats").then((r) => r.json()).then(setS).catch(() => {});
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);

  if (!s) return <p className="text-center text-inkmuted/70 py-16">Cargando…</p>;
  const k = s.kpis;
  const maxSol = Math.max(1, ...s.porEspecialidad.map((e) => e.solicitudes));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Solicitudes activas" value={String(k.activas)} sub={`${k.solicitudes_hoy} creadas hoy`} />
        <Kpi label="GMV cobrado" value={`$${k.gmv.toFixed(2)}`} sub={`comisión $${k.comision.toFixed(2)}`} />
        <Kpi label="Profesionales" value={String(k.pros_aprobados)} sub={`${k.pros_online} en línea · ${k.pros_pendientes} por verificar`} />
        <Kpi label="Calificación" value={k.rating ? k.rating.toFixed(2) : "—"} sub={`${k.completadas} completadas`} />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card className="p-5">
          <h2 className="font-bold text-sm mb-4">Demanda por especialidad</h2>
          <div className="space-y-3">
            {s.porEspecialidad.map((e) => (
              <div key={e.nombre} className="flex items-center gap-3">
                <span className="w-6 text-center">{e.icono}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium truncate">{e.nombre}</span>
                    <span className="text-inkmuted">{e.solicitudes} · ${e.gmv.toFixed(0)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-sandline/60">
                    <div
                      className="h-2 rounded-full bg-brand"
                      style={{ width: `${(e.solicitudes / maxSol) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-bold text-sm mb-4">Actividad reciente</h2>
          <div className="space-y-2.5">
            {s.eventos.length === 0 && <p className="text-sm text-inkmuted/70">Sin eventos aún.</p>}
            {s.eventos.map((e, i) => (
              <div key={i} className="flex items-center gap-2.5 text-sm">
                <span>{e.icono}</span>
                <span className="font-mono text-xs text-inkmuted">{e.codigo}</span>
                <span className="font-medium">{e.tipo.replaceAll("_", " ")}</span>
                <span className="text-xs text-inkmuted ml-auto whitespace-nowrap">{fecha(e.created_at)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Pacientes" value={String(k.pacientes)} />
        <Kpi label="Canceladas" value={String(k.canceladas)} />
        <Kpi label="Expiradas" value={String(k.expiradas)} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------- Operaciones -- */
type ReqRow = {
  id: string; codigo: string; tipo_servicio: string; estado: string;
  direccion: string; created_at: string; especialidad: string; icono: string;
  tarifa_ofertada: number | null; tarifa_final: number | null;
  paciente: string; paciente_tel: string; profesional: string | null;
  pago_metodo: string | null;
};

const FILTROS = [
  { id: "activas", label: "Activas" },
  { id: "completadas", label: "Completadas" },
  { id: "cancelada", label: "Canceladas" },
  { id: "expirada", label: "Expiradas" },
  { id: "", label: "Todas" },
];

function Operaciones() {
  const [filtro, setFiltro] = useState("activas");
  const [rows, setRows] = useState<ReqRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/requests${filtro ? `?estado=${filtro}` : ""}`);
    if (res.ok) setRows(await res.json());
  }, [filtro]);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  async function cancelar(id: string) {
    const motivo = window.prompt("Motivo de la cancelación (visible en el historial):");
    if (motivo == null) return;
    setBusy(id);
    await fetch("/api/admin/requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "cancelar", request_id: id, motivo }),
    });
    setBusy(null);
    load();
  }

  const activa = (e: string) => ["publicada", "asignada", "en_camino", "en_atencion"].includes(e);

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 flex-wrap">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFiltro(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition ${
              filtro === f.id
                ? "bg-ink text-white border-ink"
                : "bg-white border-sandline text-inkmuted hover:border-ink/30"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {rows.length === 0 && (
        <p className="text-center text-inkmuted/70 py-12">No hay solicitudes en este filtro.</p>
      )}

      <div className="space-y-2.5">
        {rows.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs text-inkmuted">{r.codigo}</span>
                  <span className="font-semibold text-sm">{r.icono} {r.especialidad}</span>
                  {r.tipo_servicio === "urgente" && (
                    <span className="rounded-full bg-coral-tint text-[#b33c2b] px-2 py-0.5 text-[11px] font-bold">⚡ urgente</span>
                  )}
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ESTADO_BADGE[r.estado] ?? "bg-sandline"}`}>
                    {r.estado.replaceAll("_", " ")}
                  </span>
                </div>
                <div className="text-xs text-inkmuted mt-1.5">
                  {r.paciente} ({r.paciente_tel}) · {r.direccion}
                </div>
                <div className="text-xs text-inkmuted mt-0.5">
                  {r.profesional ? `Atiende: ${r.profesional}` : "Sin asignar"} · {fecha(r.created_at)}
                  {r.pago_metodo && ` · pagado (${r.pago_metodo})`}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-display font-bold text-lg tabular-nums">
                  ${Number(r.tarifa_final ?? r.tarifa_ofertada ?? 0).toFixed(2)}
                </span>
                {activa(r.estado) && (
                  <button
                    disabled={busy === r.id}
                    onClick={() => cancelar(r.id)}
                    className="rounded-lg border border-[#f0b7ab] text-[#b33c2b] px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------ Profesionales -- */
type ProRow = {
  id: string; nombre: string; telefono: string; estado_verificacion: string;
  disponible: boolean; anios_experiencia: number; rating: number;
  total_servicios: number; registro_senescyt: string | null;
  especialidad: string; icono: string; neto_total: number; comision_total: number;
};

function Profesionales() {
  const [rows, setRows] = useState<ProRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [rastroDe, setRastroDe] = useState<ProRow | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/professionals");
    if (res.ok) setRows(await res.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  async function accion(id: string, accion: "suspender" | "reactivar") {
    if (accion === "suspender" && !window.confirm("¿Suspender a este profesional? Dejará de recibir solicitudes.")) return;
    setBusy(id);
    await fetch("/api/admin/professionals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ professional_id: id, accion }),
    });
    setBusy(null);
    load();
  }

  const badge: Record<string, string> = {
    aprobado: "bg-brand-tint text-brand-dark",
    pendiente: "bg-amber-100 text-amber-800",
    en_revision: "bg-amber-100 text-amber-800",
    rechazado: "bg-coral-tint text-[#b33c2b]",
    suspendido: "bg-ink text-white",
  };

  return (
    <div className="space-y-2.5">
      {rows.map((p) => (
        <Card key={p.id} className="p-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-brand-tint grid place-items-center text-lg shrink-0">{p.icono}</div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm">{p.nombre}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge[p.estado_verificacion]}`}>
                    {p.estado_verificacion.replaceAll("_", " ")}
                  </span>
                  {p.disponible && (
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-brand">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand" /> en línea
                    </span>
                  )}
                </div>
                <div className="text-xs text-inkmuted mt-1">
                  {p.especialidad} · {p.telefono}
                  {p.registro_senescyt && ` · SENESCYT ${p.registro_senescyt}`}
                </div>
                <div className="text-xs text-inkmuted mt-0.5">
                  ★ {Number(p.rating).toFixed(1)} · {p.total_servicios} servicios · {p.anios_experiencia} años
                  {p.neto_total > 0 && ` · neto $${p.neto_total.toFixed(2)} · comisión $${p.comision_total.toFixed(2)}`}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setRastroDe(rastroDe?.id === p.id ? null : p)}
                className="rounded-lg border border-sandline px-3 py-1.5 text-xs font-medium"
              >
                {rastroDe?.id === p.id ? "Ocultar rastro" : "Ver rastro 🗺️"}
              </button>
              {p.estado_verificacion === "suspendido" ? (
                <button
                  disabled={busy === p.id}
                  onClick={() => accion(p.id, "reactivar")}
                  className="rounded-lg bg-brand text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                >
                  Reactivar
                </button>
              ) : (
                <button
                  disabled={busy === p.id}
                  onClick={() => accion(p.id, "suspender")}
                  className="rounded-lg border border-[#f0b7ab] text-[#b33c2b] px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  Suspender
                </button>
              )}
            </div>
          </div>
          {rastroDe?.id === p.id && <RastroPanel professionalId={p.id} />}
        </Card>
      ))}
    </div>
  );
}

/* -------------------------------------------------------- Rastro (trail) -- */
function RastroPanel({ professionalId }: { professionalId: string }) {
  const hoy = new Date().toISOString().slice(0, 10);
  const [fecha, setFecha] = useState(hoy);
  const [puntos, setPuntos] = useState<{ lat: number; lng: number; created_at: string }[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    setCargando(true);
    fetch(`/api/admin/professionals/${professionalId}/track?fecha=${fecha}`)
      .then((r) => r.json())
      .then(setPuntos)
      .finally(() => setCargando(false));
  }, [professionalId, fecha]);

  return (
    <div className="mt-3 pt-3 border-t border-sandline space-y-2">
      <div className="flex items-center gap-2">
        <label className="text-xs font-semibold text-inkmuted">Fecha</label>
        <input
          type="date"
          value={fecha}
          max={hoy}
          onChange={(e) => setFecha(e.target.value)}
          className="rounded-lg border border-sandline px-2 py-1 text-xs"
        />
        <span className="text-xs text-inkmuted">{puntos.length} puntos registrados</span>
      </div>
      {cargando ? (
        <p className="text-xs text-inkmuted py-6 text-center">Cargando rastro…</p>
      ) : puntos.length === 0 ? (
        <p className="text-xs text-inkmuted py-6 text-center">Sin ubicaciones registradas ese día.</p>
      ) : (
        <>
          <TrailMap points={puntos} className="h-64" />
          <p className="text-[11px] text-inkmuted">
            Primer registro {fmtHoraCorta(puntos[0].created_at)} · último {fmtHoraCorta(puntos[puntos.length - 1].created_at)}
          </p>
          <div className="max-h-32 overflow-y-auto rounded-lg border border-sandline divide-y divide-sandline">
            {puntos.map((p, i) => (
              <div key={i} className="flex justify-between px-2.5 py-1.5 text-[11px]">
                <span className="text-inkmuted">{fmtHoraCorta(p.created_at)}</span>
                <span className="tabular-nums">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function fmtHoraCorta(iso: string) {
  return new Date(iso.replace(" ", "T") + "Z").toLocaleString("es-EC", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

/* ------------------------------------------------------- Credenciales -- */
type Credential = {
  id: string; tipo: string; numero: string | null;
  status: string; nota: string | null; archivo_url: string | null;
};
type CredRow = {
  professional_id: string; nombre: string; telefono: string;
  estado_verificacion: string; registro_senescyt: string | null;
  especialidad: string; icono: string; credenciales: Credential[];
};

const TIPO_LABEL: Record<string, string> = {
  cedula: "Cédula de identidad",
  titulo_senescyt: "Título registrado en SENESCYT",
  registro_acess: "Registro ACESS",
  certificado_colegio: "Certificado del colegio profesional",
};

function Credenciales() {
  const [rows, setRows] = useState<CredRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null); // data-url ampliada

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

  async function subirDoc(credentialId: string, file: File) {
    if (file.size > 2 * 1024 * 1024) {
      window.alert("La imagen supera el máximo de 2 MB.");
      return;
    }
    setBusy(credentialId);
    const data_url = await new Promise<string>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.readAsDataURL(file);
    });
    const r = await fetch(`/api/credentials/${credentialId}/file`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data_url }),
    });
    if (!r.ok) window.alert((await r.json()).error ?? "No se pudo subir la imagen.");
    setBusy(null);
    load();
  }

  const badge: Record<string, string> = {
    pendiente: "bg-amber-100 text-amber-800",
    en_revision: "bg-brand-tint text-brand-dark",
    aprobado: "bg-brand-tint text-brand-dark",
    rechazado: "bg-coral-tint text-[#b33c2b]",
    suspendido: "bg-ink text-white",
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-inkmuted">
        Regla regulatoria: un profesional sólo recibe solicitudes cuando <b>todas</b> sus
        credenciales están aprobadas. Cada credencial debe incluir la <b>imagen del documento
        legal</b>; el revisor la inspecciona antes de aprobar.
      </p>
      {zoom && (
        <div
          onClick={() => setZoom(null)}
          className="fixed inset-0 z-50 bg-ink/80 grid place-items-center p-6 cursor-zoom-out"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="Documento legal" className="max-h-[85vh] max-w-full rounded-2xl bg-white shadow-2xl" />
        </div>
      )}
      {rows.map((r) => (
        <Card key={r.professional_id} className="p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="font-bold">{r.icono} {r.nombre}</div>
              <div className="text-xs text-inkmuted">
                {r.especialidad} · {r.telefono}
                {r.registro_senescyt && ` · SENESCYT ${r.registro_senescyt}`}
              </div>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge[r.estado_verificacion]}`}>
              {r.estado_verificacion.replace("_", " ")}
            </span>
          </div>
          <div className="divide-y divide-[#f1ebe0]">
            {r.credenciales.filter(Boolean).map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  {c.archivo_url ? (
                    <button
                      onClick={() => setZoom(c.archivo_url)}
                      title="Ver documento"
                      className="w-24 h-16 shrink-0 rounded-lg border border-sandline overflow-hidden bg-sand cursor-zoom-in"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.archivo_url} alt="" className="w-full h-full object-cover" />
                    </button>
                  ) : (
                    <label className="w-24 h-16 shrink-0 rounded-lg border border-dashed border-sandline bg-sand/60 grid place-items-center text-center text-[10px] leading-tight text-inkmuted cursor-pointer hover:border-brand">
                      📎 Adjuntar documento
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={busy === c.id}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) subirDoc(c.id, f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  <div className="text-sm">
                    <div className="font-medium">{TIPO_LABEL[c.tipo] ?? c.tipo}</div>
                    <div className="text-xs text-inkmuted">
                      {c.numero ?? "—"}
                      {c.nota && <span className="text-[#b33c2b]"> · {c.nota}</span>}
                    </div>
                    {c.archivo_url && (
                      <label className="text-[11px] font-medium text-brand cursor-pointer hover:underline">
                        Reemplazar imagen
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={busy === c.id}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) subirDoc(c.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
                {c.status === "pendiente" ? (
                  <div className="flex items-center gap-2">
                    {!c.archivo_url && (
                      <span className="text-[11px] text-inkmuted">sin documento —</span>
                    )}
                    <button
                      disabled={busy === c.id}
                      onClick={() => review(c.id, "rechazado")}
                      className="rounded-lg border border-[#f0b7ab] text-[#b33c2b] px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                    >
                      Rechazar
                    </button>
                    <button
                      disabled={busy === c.id || !c.archivo_url}
                      title={c.archivo_url ? undefined : "Adjunta el documento antes de aprobar"}
                      onClick={() => review(c.id, "aprobado")}
                      className="rounded-lg bg-brand text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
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
        </Card>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------- Finanzas -- */
type Finance = {
  resumen: { gmv: number; comision: number; neto: number; tarjeta: number; efectivo: number; pagos: number };
  pagos: {
    id: string; metodo: string; monto: number; comision: number; neto: number;
    created_at: string; codigo: string; icono: string; especialidad: string;
    profesional: string | null; paciente: string;
  }[];
  liquidaciones: {
    id: string; nombre: string; icono: string; pagos: number;
    neto: number; por_transferir: number; comision_por_cobrar: number;
  }[];
};

function Finanzas() {
  const [f, setF] = useState<Finance | null>(null);
  useEffect(() => {
    fetch("/api/admin/finance").then((r) => r.json()).then(setF).catch(() => {});
  }, []);

  if (!f) return <p className="text-center text-inkmuted/70 py-16">Cargando…</p>;
  const r = f.resumen;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="GMV cobrado" value={`$${r.gmv.toFixed(2)}`} sub={`${r.pagos} pagos`} />
        <Kpi label="Comisión (18%)" value={`$${r.comision.toFixed(2)}`} sub="ingreso de la plataforma" />
        <Kpi label="Con tarjeta" value={`$${r.tarjeta.toFixed(2)}`} sub="vía Payphone (demo)" />
        <Kpi label="En efectivo" value={`$${r.efectivo.toFixed(2)}`} sub="cobrado por el profesional" />
      </div>

      <Card className="p-5">
        <h2 className="font-bold text-sm mb-1">Liquidaciones por profesional</h2>
        <p className="text-xs text-inkmuted mb-4">
          Tarjeta → la plataforma transfiere el neto al profesional. Efectivo → el profesional
          ya cobró; la plataforma le cobra la comisión.
        </p>
        {f.liquidaciones.length === 0 && <p className="text-sm text-inkmuted/70">Sin pagos aún.</p>}
        <div className="space-y-2">
          {f.liquidaciones.map((l) => (
            <div key={l.id} className="flex items-center gap-3 rounded-xl border border-sandline p-3 flex-wrap">
              <span className="w-9 h-9 rounded-full bg-brand-tint grid place-items-center">{l.icono}</span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold truncate">{l.nombre}</div>
                <div className="text-xs text-inkmuted">{l.pagos} pagos · neto total ${l.neto.toFixed(2)}</div>
              </div>
              <div className="text-right text-xs">
                <div className="font-semibold text-brand">Transferir ${l.por_transferir.toFixed(2)}</div>
                {l.comision_por_cobrar > 0 && (
                  <div className="text-[#b33c2b]">Cobrar comisión ${l.comision_por_cobrar.toFixed(2)}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="font-bold text-sm mb-4">Últimos pagos</h2>
        {f.pagos.length === 0 && <p className="text-sm text-inkmuted/70">Sin pagos aún.</p>}
        <div className="space-y-2">
          {f.pagos.map((p) => (
            <div key={p.id} className="flex items-center gap-3 text-sm flex-wrap">
              <span>{p.icono}</span>
              <span className="font-mono text-xs text-inkmuted">{p.codigo}</span>
              <span className="font-medium truncate">{p.paciente} → {p.profesional ?? "—"}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.metodo === "tarjeta" ? "bg-brand-tint text-brand-dark" : "bg-amber-100 text-amber-800"}`}>
                {p.metodo}
              </span>
              <span className="ml-auto text-xs text-inkmuted whitespace-nowrap">{fecha(p.created_at)}</span>
              <span className="font-display font-bold tabular-nums">${p.monto.toFixed(2)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
