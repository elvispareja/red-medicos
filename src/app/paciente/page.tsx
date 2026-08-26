"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PickMap, RadarMap, TrackMap } from "@/components/maps";
import { ChatPanel } from "@/components/chat";
import { clearSession, requireRole } from "@/lib/session";

/* ============================================================================
   App del Paciente — flujo completo del PRD §3:
   home (especialidades) → wizard → espera/ofertas → servicio en curso → rating
   ========================================================================== */

type Specialty = {
  id: string; nombre: string; descripcion: string; icono: string;
  tarifa_base: number; duracion_min: number; permite_urgencia: boolean;
  banda_programado: Band; banda_urgente: Band;
};
type Band = { recomendada: number; piso: number; techo: number };
type Session = {
  paciente: {
    id: string; nombre: string; direccion_frecuente: string;
    lat_frecuente: number; lng_frecuente: number;
  };
};
type Bid = {
  id: string; monto_propuesto: number; mensaje: string | null;
  eta_minutos: number | null; estado: string; nombre: string;
  calificacion: number; total_servicios: number; anios_experiencia: number;
  registro_senescyt: string | null;
};
type LiveRequest = {
  id: string; codigo: string; estado: string; tipo_servicio: string;
  especialidad: string; icono: string; direccion: string;
  lat: number; lng: number;
  tarifa_recomendada: number; piso_tarifa: number; techo_tarifa: number;
  tarifa_ofertada: number; tarifa_final: number | null; ola_actual: number;
  social: { notificados: number; vieron: number };
  bids: Bid[];
  profesional: {
    id: string; nombre: string; bio: string | null; registro_senescyt: string;
    calificacion: number; total_servicios: number; anios_experiencia: number;
    pos: { lat: number; lng: number; eta_min: number | null } | null;
  } | null;
  pago: { metodo: string } | null;
  motivo_cierre: string | null;
};
type NearbyPro = { lat: number; lng: number; icono: string };

const REQUISITOS = [
  "Requiere inyectología", "Paciente adulto mayor", "Post-quirúrgico",
  "Paciente encamado", "Requiere insumos", "Primera consulta",
];

export default function PacienteApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [view, setView] = useState<"home" | "wizard" | "live">("home");
  const [requestId, setRequestId] = useState<string | null>(null);

  useEffect(() => {
    const s = requireRole("paciente");
    if (s) setSession({ paciente: s.user });
    fetch("/api/specialties").then((r) => r.json()).then(setSpecialties);
  }, []);

  if (!session || specialties.length === 0)
    return <Screen><p className="text-center text-inkmuted/70 py-20">Cargando…</p></Screen>;

  return (
    <Screen>
      {view === "home" && (
        <HomeView
          paciente={session.paciente}
          specialties={specialties}
          onPick={() => setView("wizard")}
        />
      )}
      {view === "wizard" && (
        <Wizard
          session={session}
          specialties={specialties}
          onBack={() => setView("home")}
          onPublished={(id) => { setRequestId(id); setView("live"); }}
        />
      )}
      {view === "live" && requestId && (
        <LiveView
          requestId={requestId}
          onExit={() => { setRequestId(null); setView("home"); }}
        />
      )}
    </Screen>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-lg min-h-screen bg-white shadow-sm">
      <div className="sticky top-0 z-10 bg-brand text-white px-4 py-3 flex items-center gap-3">
        <Link href="/" className="text-brand-tint/90 hover:text-white">←</Link>
        <span className="font-semibold">Red Médicos · Paciente</span>
      </div>
      <div className="p-4 pb-24">{children}</div>
    </main>
  );
}

/* ---------------------------------------------------------------- Home -- */
function HomeView({
  paciente, specialties, onPick,
}: {
  paciente: Session["paciente"];
  specialties: Specialty[];
  onPick: (s: Specialty) => void;
}) {
  const [nearby, setNearby] = useState<{ total: number; pros: NearbyPro[] } | null>(null);

  useEffect(() => {
    fetch(`/api/pros/nearby?lat=${paciente.lat_frecuente}&lng=${paciente.lng_frecuente}`)
      .then((r) => r.json())
      .then(setNearby)
      .catch(() => {});
  }, [paciente.lat_frecuente, paciente.lng_frecuente]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Hola, {paciente.nombre.split(" ")[0]} 👋</h1>
        <p className="text-inkmuted text-sm">¿Qué atención necesitas hoy?</p>
      </div>

      {/* Radar de profesionales cercanos (modo anónimo) */}
      <div className="space-y-1.5">
        <RadarMap
          lat={paciente.lat_frecuente}
          lng={paciente.lng_frecuente}
          pros={nearby?.pros ?? []}
        />
        {nearby && nearby.total > 0 && (
          <p className="text-xs text-brand text-center font-medium">
            🟢 {nearby.total} profesional{nearby.total > 1 ? "es" : ""} de la salud
            disponible{nearby.total > 1 ? "s" : ""} cerca de ti
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {specialties.map((s) => (
          <button
            key={s.id}
            onClick={() => onPick(s)}
            className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-4 text-left hover:border-brand hover:shadow transition"
          >
            <div className="text-3xl">{s.icono}</div>
            <div className="font-semibold mt-2 leading-tight">{s.nombre}</div>
            <div className="text-xs text-inkmuted mt-1 line-clamp-2">{s.descripcion}</div>
            <div className="text-brand text-sm font-semibold mt-2">
              desde ${s.banda_programado.piso.toFixed(2)}
            </div>
          </button>
        ))}
      </div>
      <p className="text-xs text-inkmuted/70 text-center">
        Todos los profesionales tienen credenciales verificadas (SENESCYT/ACESS)
      </p>
    </div>
  );
}

/* -------------------------------------------------------------- Wizard -- */
function Wizard({
  session, specialties, onBack, onPublished,
}: {
  session: Session; specialties: Specialty[];
  onBack: () => void; onPublished: (id: string) => void;
}) {
  const p = session.paciente;
  const [step, setStep] = useState(0);
  const [specialtyId, setSpecialtyId] = useState(specialties[0].id);
  const [tipo, setTipo] = useState<"urgente" | "programado">("urgente");
  const [coords, setCoords] = useState({ lat: p.lat_frecuente, lng: p.lng_frecuente });
  const [geoBusy, setGeoBusy] = useState(false);
  const dirManual = useRef(false); // si el usuario escribió a mano, no sobreescribir
  const [direccion, setDireccion] = useState(p.direccion_frecuente ?? "");
  const [referencia, setReferencia] = useState("");
  const [paraTerceros, setParaTerceros] = useState(false);
  const [pacienteNombre, setPacienteNombre] = useState("");
  const [pacienteEdad, setPacienteEdad] = useState("");
  const [fecha, setFecha] = useState("");
  const [motivo, setMotivo] = useState("");
  const [requisitos, setRequisitos] = useState<string[]>([]);
  const [oferta, setOferta] = useState<number | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const spec = specialties.find((s) => s.id === specialtyId)!;
  const band = tipo === "urgente" ? spec.banda_urgente : spec.banda_programado;
  const ofertaActual = oferta ?? band.recomendada;

  const steps = ["Servicio", "¿Dónde y quién?", "Motivo", "Tarifa"];

  const toggleReq = (r: string) =>
    setRequisitos((xs) => (xs.includes(r) ? xs.filter((x) => x !== r) : [...xs, r]));

  // Geocodificación inversa (Nominatim/OSM): al mover el pin se sugiere la
  // dirección. Best-effort: si no hay internet o falla, se escribe a mano.
  useEffect(() => {
    if (dirManual.current) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lng}&accept-language=es`,
        );
        const d = await res.json();
        if (d.display_name && !dirManual.current)
          setDireccion(d.display_name.split(",").slice(0, 3).join(","));
      } catch { /* sin conexión al geocoder: el campo manual sigue disponible */ }
    }, 700);
    return () => clearTimeout(t);
  }, [coords]);

  function usarMiUbicacion() {
    if (!navigator.geolocation) return;
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        dirManual.current = false;
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoBusy(false);
      },
      () => setGeoBusy(false),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function publicar() {
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_id: p.id,
          specialty_id: specialtyId,
          tipo_servicio: tipo,
          lat: coords.lat, lng: coords.lng,
          direccion, referencia: referencia || undefined,
          para_terceros: paraTerceros,
          paciente_nombre: paraTerceros ? pacienteNombre : undefined,
          paciente_edad: paraTerceros && pacienteEdad ? Number(pacienteEdad) : undefined,
          motivo, requisitos,
          programado_para:
            tipo === "programado" && fecha ? new Date(fecha).toISOString() : undefined,
          tarifa_ofertada: ofertaActual,
          consentimiento_lopdp: consent,
        }),
      });
      // Un 500 puede venir con cuerpo vacío: sin esto, res.json() lanza y el
      // wizard se queda colgado sin explicar nada al paciente.
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 401 && data?.code === "sesion_invalida") {
          clearSession();
          window.location.assign("/login?rol=paciente");
          return;
        }
        setError(data?.error ?? "No pudimos publicar tu solicitud. Inténtalo de nuevo.");
        return;
      }
      onPublished(data.id);
    } catch {
      setError("No pudimos conectar con el servidor. Revisa tu conexión.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <button onClick={step === 0 ? onBack : () => setStep(step - 1)} className="text-inkmuted/70">←</button>
        <div className="flex-1 flex gap-1">
          {steps.map((_, i) => (
            <div key={i} className={`h-1.5 flex-1 rounded ${i <= step ? "bg-brand-tint0" : "bg-slate-200"}`} />
          ))}
        </div>
      </div>
      <h2 className="font-bold text-lg">{steps[step]}</h2>

      {step === 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {specialties.map((s) => (
              <button
                key={s.id}
                onClick={() => setSpecialtyId(s.id)}
                className={`rounded-xl border p-3 text-left ${specialtyId === s.id ? "border-brand bg-brand-tint" : "border-sandline"}`}
              >
                <span className="text-xl">{s.icono}</span>
                <div className="text-sm font-medium">{s.nombre}</div>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#4a5a56]">¿Cuándo lo necesitas?</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={!spec.permite_urgencia}
                onClick={() => setTipo("urgente")}
                className={`rounded-xl border p-3 text-left ${tipo === "urgente" ? "border-brand bg-brand-tint" : "border-sandline"} disabled:opacity-40`}
              >
                <div className="font-semibold text-sm">⚡ Ahora</div>
                <div className="text-xs text-inkmuted">En 1–2 horas. Asignación automática.</div>
              </button>
              <button
                onClick={() => setTipo("programado")}
                className={`rounded-xl border p-3 text-left ${tipo === "programado" ? "border-brand bg-brand-tint" : "border-sandline"}`}
              >
                <div className="font-semibold text-sm">📅 Programar</div>
                <div className="text-xs text-inkmuted">Eliges entre las ofertas recibidas.</div>
              </button>
            </div>
            {tipo === "programado" && (
              <input
                type="datetime-local"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full rounded-xl border border-sandline p-3 text-sm"
              />
            )}
          </div>
          <NextBtn
            disabled={tipo === "programado" && !fecha}
            onClick={() => setStep(1)}
          />
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          {/* Elige el punto de encuentro (patrón DiDi: pin fijo, mapa móvil) */}
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-[#4a5a56]">
              Mueve el mapa hasta ubicar el pin en tu domicilio
            </p>
            <PickMap
              lat={coords.lat}
              lng={coords.lng}
              onMove={(lat, lng) => setCoords({ lat, lng })}
            />
            <button
              onClick={usarMiUbicacion}
              disabled={geoBusy}
              className="w-full rounded-xl border border-sandline py-2.5 text-sm font-medium disabled:opacity-40"
            >
              {geoBusy ? "Obteniendo ubicación…" : "🎯 Usar mi ubicación actual"}
            </button>
          </div>
          <label className="block text-sm">
            <span className="text-[#4a5a56] font-medium">Dirección del domicilio</span>
            <input
              value={direccion}
              onChange={(e) => {
                dirManual.current = true;
                setDireccion(e.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-sandline p-3"
              placeholder="Av. Antonio José de Sucre 305, Quito"
            />
          </label>
          <label className="block text-sm">
            <span className="text-[#4a5a56] font-medium">Referencia (opcional)</span>
            <input
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
              className="mt-1 w-full rounded-xl border border-sandline p-3"
              placeholder="Edificio blanco, portón negro"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-sandline p-3">
            <span className="text-sm font-medium">La atención es para otra persona</span>
            <input
              type="checkbox"
              checked={paraTerceros}
              onChange={(e) => setParaTerceros(e.target.checked)}
              className="h-5 w-5 accent-brand"
            />
          </label>
          {paraTerceros && (
            <div className="grid grid-cols-2 gap-2">
              <input
                value={pacienteNombre}
                onChange={(e) => setPacienteNombre(e.target.value)}
                className="rounded-xl border border-sandline p-3 text-sm"
                placeholder="Nombre del paciente"
              />
              <input
                value={pacienteEdad}
                onChange={(e) => setPacienteEdad(e.target.value)}
                type="number"
                className="rounded-xl border border-sandline p-3 text-sm"
                placeholder="Edad"
              />
            </div>
          )}
          <NextBtn disabled={direccion.trim().length < 5} onClick={() => setStep(2)} />
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <label className="block text-sm">
            <span className="text-[#4a5a56] font-medium">Motivo de la consulta</span>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-xl border border-sandline p-3"
              placeholder="Ej: fiebre alta desde ayer, necesito revisión y receta"
            />
          </label>
          <div>
            <p className="text-sm font-medium text-[#4a5a56] mb-2">Requisitos (opcional)</p>
            <div className="flex flex-wrap gap-2">
              {REQUISITOS.map((r) => (
                <button
                  key={r}
                  onClick={() => toggleReq(r)}
                  className={`rounded-full px-3 py-1.5 text-xs border ${requisitos.includes(r) ? "bg-brand text-white border-brand" : "border-sandline text-[#4a5a56]"}`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-brand-tint border border-[#cfe2de] p-3 text-xs text-brand-dark">
            🔒 Tu información de salud es <b>dato sensible</b> protegido por la LOPDP.
            Sólo la verá el profesional que atienda tu solicitud.
          </div>
          <NextBtn disabled={motivo.trim().length < 5} onClick={() => setStep(3)} />
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-4 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-inkmuted">Tarifa recomendada</span>
              <span className="font-semibold">${band.recomendada.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-center gap-4">
              <button
                onClick={() => setOferta(Math.max(band.piso, +(ofertaActual - 1).toFixed(2)))}
                className="h-10 w-10 rounded-full border border-sandline text-lg"
              >−</button>
              <div className="font-display text-4xl font-bold tabular-nums">
                ${ofertaActual.toFixed(2)}
              </div>
              <button
                onClick={() => setOferta(Math.min(band.techo, +(ofertaActual + 1).toFixed(2)))}
                className="h-10 w-10 rounded-full border border-sandline text-lg"
              >+</button>
            </div>
            <p className="text-xs text-center text-inkmuted">
              Banda protegida: ${band.piso.toFixed(2)} – ${band.techo.toFixed(2)}.
              El mínimo (85%) protege la calidad del servicio.
            </p>
          </div>

          <label className="flex gap-3 rounded-xl border border-sandline p-3 text-xs text-[#4a5a56]">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-brand"
            />
            <span>
              Autorizo el tratamiento de mis datos personales y de salud para
              gestionar esta atención, conforme a la <b>Ley Orgánica de
              Protección de Datos Personales</b> del Ecuador.
            </span>
          </label>

          {error && (
            <div className="rounded-xl bg-coral-tint border border-[#f5c9bf] p-3 text-sm text-[#b33c2b]">
              {error}
            </div>
          )}

          <button
            disabled={!consent || sending}
            onClick={publicar}
            className="w-full rounded-2xl bg-brand text-white py-4 font-semibold text-lg disabled:opacity-40"
          >
            {sending ? "Publicando…" : tipo === "urgente" ? "Buscar profesional ahora" : "Publicar solicitud"}
          </button>
        </div>
      )}
    </div>
  );
}

function NextBtn({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="w-full rounded-2xl bg-ink text-white py-3.5 font-semibold disabled:opacity-30"
    >
      Continuar
    </button>
  );
}

/* --------------------------------------------------------------- Pago -- */
function PayCard({
  requestId, total, onPaid,
}: {
  requestId: string; total: number; onPaid: () => void;
}) {
  const [metodo, setMetodo] = useState<"tarjeta" | "efectivo">("tarjeta");
  const [busy, setBusy] = useState(false);

  async function pagar() {
    setBusy(true);
    await fetch(`/api/requests/${requestId}/payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ metodo }),
    });
    setBusy(false);
    onPaid();
  }

  return (
    <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-5 space-y-4">
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">Total a pagar</span>
        <span className="font-display text-3xl font-bold tabular-nums">${total.toFixed(2)}</span>
      </div>
      <div className="space-y-2">
        <button
          onClick={() => setMetodo("tarjeta")}
          className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left ${metodo === "tarjeta" ? "border-brand bg-brand-tint/40" : "border-sandline"}`}
        >
          <span className="w-10 h-7 rounded-md bg-ink text-white grid place-items-center text-[9px] font-bold">VISA</span>
          <span className="flex-1">
            <span className="block text-sm font-semibold">Tarjeta ···· 4471</span>
            <span className="text-xs text-inkmuted">Payphone · pago protegido (demo)</span>
          </span>
          <span className={`w-5 h-5 rounded-full border-[6px] ${metodo === "tarjeta" ? "border-brand" : "border-sandline bg-white border-[1.5px]"}`} />
        </button>
        <button
          onClick={() => setMetodo("efectivo")}
          className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left ${metodo === "efectivo" ? "border-brand bg-brand-tint/40" : "border-sandline"}`}
        >
          <span className="w-10 h-7 rounded-md bg-brand-tint grid place-items-center text-sm">💵</span>
          <span className="flex-1">
            <span className="block text-sm font-semibold">Efectivo al profesional</span>
            <span className="text-xs text-inkmuted">Registramos el cobro para tu recibo</span>
          </span>
          <span className={`w-5 h-5 rounded-full border-[6px] ${metodo === "efectivo" ? "border-brand" : "border-sandline bg-white border-[1.5px]"}`} />
        </button>
      </div>
      <button
        onClick={pagar}
        disabled={busy}
        className="w-full rounded-2xl bg-brand text-white py-3.5 font-semibold disabled:opacity-40"
      >
        {busy ? "Procesando…" : metodo === "tarjeta" ? `Pagar $${total.toFixed(2)}` : "Registrar pago en efectivo"}
      </button>
      <p className="text-center text-[11px] text-inkmuted">🔒 Recibo con desglose disponible al finalizar</p>
    </div>
  );
}

/* ------------------------------------------------------- Live / espera -- */
function LiveView({ requestId, onExit }: { requestId: string; onExit: () => void }) {
  const [r, setR] = useState<LiveRequest | null>(null);
  const [rated, setRated] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/requests/${requestId}`);
    if (res.ok) setR(await res.json());
  }, [requestId]);

  useEffect(() => {
    load();
    timer.current = setInterval(load, 3500);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [load]);

  const terminal = useMemo(
    () => ["cancelada", "expirada", "calificada"].includes(r?.estado ?? ""),
    [r?.estado],
  );
  useEffect(() => {
    if (terminal && timer.current) clearInterval(timer.current);
  }, [terminal]);

  if (!r) return <p className="text-center text-inkmuted/70 py-20">Cargando…</p>;

  async function cancelar() {
    await fetch(`/api/requests/${requestId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancelar" }),
    });
    load();
  }
  async function aceptarOferta(bidId: string) {
    await fetch(`/api/requests/${requestId}/bids`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bid_id: bidId }),
    });
    load();
  }
  async function calificar(estrellas: number) {
    await fetch(`/api/requests/${requestId}/rating`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ autor_tipo: "paciente", estrellas }),
    });
    setRated(true);
    load();
  }

  const badge: Record<string, [string, string]> = {
    publicada: ["Buscando", "bg-amber-100 text-amber-800"],
    asignada: ["Asignada", "bg-brand-tint text-brand-dark"],
    en_camino: ["En camino", "bg-brand-tint text-brand-dark"],
    en_atencion: ["En atención", "bg-brand-tint text-brand-dark"],
    completada: ["Completada", "bg-brand-tint text-brand-dark"],
    calificada: ["Finalizada", "bg-sandline/60 text-inkmuted"],
    cancelada: ["Cancelada", "bg-rose-100 text-[#b33c2b]"],
    expirada: ["Sin cobertura", "bg-sandline text-inkmuted"],
  };
  const [label, cls] = badge[r.estado] ?? [r.estado, "bg-slate-100"];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs text-inkmuted/70">{r.codigo}</div>
          <h2 className="font-bold text-lg">{r.icono} {r.especialidad}</h2>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${cls}`}>{label}</span>
      </div>

      {r.estado === "publicada" && (
        <>
          <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-5 text-center space-y-3">
            <div className="animate-pulse text-4xl">📡</div>
            <p className="font-semibold">
              {r.tipo_servicio === "urgente"
                ? `Buscando profesionales en tu zona (ola ${r.ola_actual} de 3)…`
                : "Tu solicitud está publicada. Esperando ofertas…"}
            </p>
            {r.social.notificados > 0 && (
              <p className="text-sm text-brand">
                {r.social.vieron > 0
                  ? `${r.social.vieron} profesional${r.social.vieron > 1 ? "es están" : " está"} revisando tu solicitud`
                  : `${r.social.notificados} profesional${r.social.notificados > 1 ? "es" : ""} notificado${r.social.notificados > 1 ? "s" : ""} cerca de ti`}
              </p>
            )}
            <p className="text-xs text-inkmuted/70">Esto puede demorar unos minutos.</p>
          </div>

          {r.tipo_servicio === "programado" && r.bids.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold text-sm text-[#4a5a56]">
                Ofertas recibidas ({r.bids.length})
              </h3>
              {r.bids.map((b) => (
                <div key={b.id} className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{b.nombre}</div>
                      <div className="text-xs text-inkmuted">
                        ⭐ {Number(b.calificacion).toFixed(1)} · {b.total_servicios} servicios ·{" "}
                        {b.anios_experiencia} años exp.
                      </div>
                      {b.registro_senescyt && (
                        <div className="text-xs text-brand">
                          ✓ SENESCYT {b.registro_senescyt}
                        </div>
                      )}
                    </div>
                    <div className="text-xl font-bold">${b.monto_propuesto.toFixed(2)}</div>
                  </div>
                  {b.mensaje && <p className="text-sm text-[#4a5a56]">“{b.mensaje}”</p>}
                  <button
                    onClick={() => aceptarOferta(b.id)}
                    className="w-full rounded-xl bg-brand text-white py-2.5 text-sm font-semibold"
                  >
                    Elegir a este profesional
                  </button>
                </div>
              ))}
            </div>
          )}

          <button onClick={cancelar} className="w-full rounded-xl border border-[#f0b7ab] text-[#b33c2b] py-3 text-sm font-medium">
            Cancelar solicitud
          </button>
        </>
      )}

      {/* Mapa de seguimiento: profesional → domicilio (patrón DiDi) */}
      {["asignada", "en_camino", "en_atencion"].includes(r.estado) && r.profesional && (
        <div className="space-y-1.5">
          <TrackMap
            home={{ lat: r.lat, lng: r.lng }}
            pro={r.profesional.pos ? { lat: r.profesional.pos.lat, lng: r.profesional.pos.lng } : null}
          />
          {r.estado === "en_camino" && r.profesional.pos?.eta_min != null && (
            <p className="text-center text-sm font-semibold text-brand-dark">
              🚗 Llega en ~{r.profesional.pos.eta_min} min
            </p>
          )}
        </div>
      )}

      {["asignada", "en_camino", "en_atencion", "completada", "calificada"].includes(r.estado) &&
        r.profesional && (
          <div className="rounded-2xl border border-[#cfe2de] bg-brand-tint p-4 space-y-1">
            <div className="text-xs text-brand font-medium">Tu profesional</div>
            <div className="font-bold text-lg">{r.profesional.nombre}</div>
            <div className="text-sm text-[#4a5a56]">
              ⭐ {Number(r.profesional.calificacion).toFixed(1)} ·{" "}
              {r.profesional.total_servicios} servicios ·{" "}
              {r.profesional.anios_experiencia} años de experiencia
            </div>
            <div className="text-xs text-brand">
              ✓ Registro SENESCYT verificado: {r.profesional.registro_senescyt}
            </div>
            {r.tarifa_final != null && (
              <div className="text-sm font-semibold pt-1">
                Tarifa acordada: ${Number(r.tarifa_final).toFixed(2)}
              </div>
            )}
          </div>
        )}

      {["asignada", "en_camino", "en_atencion"].includes(r.estado) && r.profesional && (
        <ChatPanel
          requestId={requestId}
          autorTipo="paciente"
          titulo={r.profesional.nombre}
        />
      )}

      {r.estado === "asignada" && (
        <p className="text-center text-sm text-inkmuted">El profesional confirmará su salida en breve.</p>
      )}
      {r.estado === "en_camino" && (
        <div className="rounded-2xl border border-[#cfe2de] bg-brand-tint p-4 text-center text-sm text-brand-dark">
          🚗 El profesional va en camino a tu domicilio.
        </div>
      )}
      {r.estado === "en_atencion" && (
        <div className="rounded-2xl border border-indigo-200 bg-brand-tint p-4 text-center text-sm text-brand-dark">
          🩺 Atención en curso.
        </div>
      )}

      {r.estado === "completada" && !r.pago && (
        <PayCard
          requestId={requestId}
          total={Number(r.tarifa_final ?? r.tarifa_ofertada)}
          onPaid={load}
        />
      )}

      {r.estado === "completada" && r.pago && !rated && (
        <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-5 text-center space-y-3">
          <p className="font-semibold">¿Cómo fue tu atención?</p>
          <div className="flex justify-center gap-2 text-3xl">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => calificar(n)} className="hover:scale-110 transition">
                ⭐
              </button>
            ))}
          </div>
          <p className="text-xs text-inkmuted/70">Toca una estrella (1 a 5, de izquierda a derecha)</p>
        </div>
      )}

      {(r.estado === "calificada" || (r.estado === "completada" && rated)) && (
        <div className="text-center space-y-3 py-4">
          <div className="text-4xl">✅</div>
          <p className="font-semibold">¡Gracias por usar Red Médicos!</p>
        </div>
      )}

      {(terminal || rated) && (
        <button onClick={onExit} className="w-full rounded-xl bg-ink text-white py-3 font-semibold">
          Volver al inicio
        </button>
      )}

      {(r.estado === "cancelada" || r.estado === "expirada") && r.motivo_cierre && (
        <p className="text-center text-sm text-inkmuted">{r.motivo_cierre}</p>
      )}
    </div>
  );
}
