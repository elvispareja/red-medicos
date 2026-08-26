"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RadarMap, TrackMap } from "@/components/maps";
import { ChatPanel } from "@/components/chat";
import { clearSession, requireRole, saveSession } from "@/lib/session";

/* ============================================================================
   App del Profesional:
   selector de perfil demo → bandeja (urgentes por ola + programadas para
   ofertar) → servicio activo con transiciones de estado.
   ========================================================================== */

type ProProfile = {
  id: string; nombre: string; especialidad: string; icono: string;
  estado_verificacion: string; calificacion: number;
};
type UrgentCard = {
  id: string; codigo: string; direccion: string; referencia: string | null;
  motivo: string; requisitos: string[]; tarifa_ofertada: number;
  distancia_km: number; ola: number; especialidad: string; icono: string;
  paciente_edad: number | null; lat: number; lng: number;
};
type ScheduledCard = {
  id: string; codigo: string; direccion: string; motivo: string;
  requisitos: string[]; programado_para: string | null;
  tarifa_ofertada: number; tarifa_recomendada: number;
  piso_tarifa: number; techo_tarifa: number; distancia_km: number | null;
  especialidad: string; icono: string; lat: number; lng: number;
  mi_oferta_estado: string | null; mi_oferta_monto: number | null;
};
type ActiveService = {
  id: string; codigo: string; estado: string; direccion: string;
  referencia: string | null; motivo: string; paciente: string;
  paciente_nombre: string | null; para_terceros: boolean;
  tarifa_final: number; especialidad: string; icono: string;
  lat: number; lng: number;
};
type Feed = {
  verificado: boolean;
  disponible: boolean;
  pos: { lat: number; lng: number } | null;
  urgentes: UrgentCard[]; programadas: ScheduledCard[];
  activa: ActiveService | null;
};

export default function ProApp() {
  const [profile, setProfile] = useState<ProProfile | null>(null);

  useEffect(() => {
    const s = requireRole("profesional");
    if (s) setProfile(s.user);
  }, []);

  return (
    <main className="mx-auto max-w-lg min-h-screen bg-white shadow-sm">
      <div className="sticky top-0 z-10 bg-[#0b3b39] text-white px-4 py-3 flex items-center gap-3">
        <Link href="/" className="text-[#9ec3bd] hover:text-white">←</Link>
        <span className="font-semibold flex-1">Red Médicos · Profesional</span>
        {profile && (
          <button
            onClick={() => { clearSession(); window.location.assign("/login?rol=profesional"); }}
            className="text-xs text-[#9ec3bd] underline"
          >
            salir
          </button>
        )}
      </div>
      <div className="p-4 pb-24">
        {!profile ? (
          <p className="text-center text-inkmuted/70 py-20">Cargando…</p>
        ) : (
          <ProDashboard proId={profile.id} profile={profile} />
        )}
      </div>
    </main>
  );
}

/* ------------------------------------------------- Cambio de perfil demo -- */

/**
 * Sin login real, la demo entra siempre con el mismo profesional. Para poder
 * atender una solicitud hay que estar en la piel de alguien de ESA especialidad
 * (el broadcast sólo convoca a la especialidad pedida), así que aquí se puede
 * saltar entre los perfiles del seed.
 */
function SwitchPerfil({ actual }: { actual: string }) {
  const [pros, setPros] = useState<ProProfile[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [reubicando, setReubicando] = useState<string | null>(null);

  /* El seed pone a todos en el centro de Quito: si pruebas desde otro sitio,
     tu GPS queda fuera de las olas y nadie recibe la solicitud. */
  function traerAMiZona() {
    if (!navigator.geolocation) {
      setReubicando("Este navegador no da ubicación");
      return;
    }
    setReubicando("Obteniendo tu ubicación…");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setReubicando("Reubicando…");
        const res = await fetch("/api/pro/demo-relocate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        }).catch(() => null);
        if (res?.ok) {
          const d = await res.json();
          setReubicando(`✅ ${d.reubicados} profesionales ahora están cerca de ti`);
        } else {
          setReubicando("No se pudo reubicar");
        }
      },
      () => setReubicando("Permiso de ubicación denegado"),
      { enableHighAccuracy: true },
    );
  }

  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then((d) => setPros(d.profesionales ?? []))
      .catch(() => {});
  }, []);

  if (pros.length === 0) return null;

  function entrarComo(p: ProProfile) {
    saveSession({ rol: "profesional", user: p });
    window.location.reload();
  }

  return (
    <div className="rounded-xl border border-sandline bg-sand/60 p-3">
      <button
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full items-center justify-between text-xs font-semibold text-inkmuted"
      >
        <span>🎭 Modo demo · cambiar de profesional</span>
        <span>{abierto ? "▲" : "▼"}</span>
      </button>
      {abierto && (
        <button
          onClick={traerAMiZona}
          className="mt-2 w-full rounded-lg border border-brand/30 bg-white px-2 py-2 text-xs font-semibold text-brand"
        >
          {reubicando ?? "📍 Traer los profesionales demo a mi ubicación"}
        </button>
      )}
      {abierto && (
        <div className="mt-2 space-y-1">
          {pros.map((p) => {
            const esActual = p.id === actual;
            const noApto = p.estado_verificacion !== "aprobado";
            return (
              <button
                key={p.id}
                disabled={esActual}
                onClick={() => entrarComo(p)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${
                  esActual ? "bg-brand-tint font-semibold" : "hover:bg-white"
                }`}
              >
                <span>{p.icono}</span>
                <span className="min-w-0 flex-1 truncate">
                  {p.nombre}
                  <span className="text-inkmuted"> · {p.especialidad}</span>
                </span>
                {noApto && <span className="text-[10px] text-coral">sin verificar</span>}
                {esActual && <span className="text-[10px] text-brand">activo</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Dashboard -- */

function ProDashboard({ proId, profile }: { proId: string; profile: ProProfile }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [bidFor, setBidFor] = useState<ScheduledCard | null>(null);
  const [tab, setTab] = useState<"solicitudes" | "ganancias">("solicitudes");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/pro/feed?professional_id=${proId}`);
    if (res.ok) setFeed(await res.json());
  }, [proId]);

  useEffect(() => {
    load();
    timer.current = setInterval(load, 4000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [load]);

  /* Ponerse en línea / fuera de línea: broadcastWave sólo convoca a los
     profesionales con disponible=1. */
  async function toggleDisponible() {
    const nuevo = !feed?.disponible;
    setFeed((f) => (f ? { ...f, disponible: nuevo } : f));   // respuesta inmediata
    const res = await fetch("/api/pro/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ professional_id: proId, disponible: nuevo }),
    }).catch(() => null);
    if (!res || !res.ok) setError("No pudimos cambiar tu disponibilidad.");
    load();
  }

  /* Rastro de ubicación: mientras el profesional está en la app, reporta
     su posición cada 20s para que quede en el histórico (ver en Backoffice). */
  const activeReqId = useRef<string | null>(null);
  useEffect(() => { activeReqId.current = feed?.activa?.id ?? null; }, [feed?.activa?.id]);
  useEffect(() => {
    if (!navigator.geolocation) return;
    const report = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetch("/api/pro/location", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              professional_id: proId,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              request_id: activeReqId.current,
            }),
          }).catch(() => {});
        },
        () => {},
        { enableHighAccuracy: true },
      );
    };
    report();
    const id = setInterval(report, 20000);
    return () => clearInterval(id);
  }, [proId]);

  async function action(requestId: string, a: string) {
    setError(null);
    const res = await fetch("/api/pro/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ professional_id: proId, request_id: requestId, action: a }),
    });
    if (!res.ok) setError((await res.json()).error ?? "Error");
    load();
  }

  if (!feed) return <p className="text-center text-inkmuted/70 py-20">Cargando…</p>;

  if (!feed.verificado)
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center space-y-2">
        <div className="text-3xl">🕓</div>
        <p className="font-semibold text-amber-800">Tu cuenta está en verificación</p>
        <p className="text-sm text-amber-700">
          Podrás recibir solicitudes cuando el equipo valide tus credenciales
          (SENESCYT / ACESS). Esto es obligatorio por regulación sanitaria.
        </p>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="text-3xl">{profile.icono}</span>
        <div className="min-w-0 flex-1">
          <h1 className="font-bold truncate">{profile.nombre}</h1>
          <p className="text-xs text-inkmuted">
            {profile.especialidad} ·{" "}
            <span className={feed?.disponible ? "text-brand font-semibold" : "text-coral font-semibold"}>
              {feed?.disponible ? "en línea" : "fuera de línea"}
            </span>
          </p>
        </div>
        <button
          onClick={toggleDisponible}
          aria-pressed={!!feed?.disponible}
          title={feed?.disponible ? "Dejar de recibir solicitudes" : "Empezar a recibir solicitudes"}
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${feed?.disponible ? "bg-brand" : "bg-sandline"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${feed?.disponible ? "left-6" : "left-1"}`} />
        </button>
      </div>

      {feed && !feed.disponible && (
        <div className="rounded-xl bg-coral-tint border border-[#f5c9bf] p-3 text-sm text-[#b33c2b]">
          Estás <b>fuera de línea</b>: el motor de matching no te va a convocar a
          ninguna solicitud. Activa el interruptor para empezar a recibirlas.
        </div>
      )}

      <SwitchPerfil actual={proId} />

      {error && (
        <div className="rounded-xl bg-coral-tint border border-[#f5c9bf] p-3 text-sm text-[#b33c2b]">{error}</div>
      )}

      <div className="flex gap-1 rounded-xl bg-sandline/50 p-1">
        {(["solicitudes", "ganancias"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold capitalize transition ${tab === t ? "bg-white shadow-sm" : "text-inkmuted"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "ganancias" && <EarningsView proId={proId} />}

      {tab === "solicitudes" && (<>

      {/* -------- Radar de solicitudes: pacientes cerca del profesional -------- */}
      {feed.pos && !feed.activa && (
        <div className="space-y-1.5">
          <RadarMap
            lat={feed.pos.lat}
            lng={feed.pos.lng}
            pros={[
              // solicitudes urgentes en broadcast → ⚡ / programadas abiertas → 📅
              ...feed.urgentes.map((u) => ({ lat: u.lat, lng: u.lng, icono: "⚡" })),
              ...feed.programadas.map((s) => ({ lat: s.lat, lng: s.lng, icono: "📅" })),
            ]}
          />
          <p className="text-xs text-inkmuted text-center">
            Tú estás en el punto azul · ⚡ urgentes cerca de ti · 📅 programadas de tu especialidad
          </p>
        </div>
      )}

      {/* -------- Servicio activo -------- */}
      {feed.activa && (
        <section className="rounded-2xl border-[1.5px] border-[#8fbcb6] bg-brand-tint p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-brand-dark">Servicio en curso · {feed.activa.codigo}</h2>
            <span className="text-xs bg-[#0b3b39] text-white rounded-full px-2 py-1">
              {feed.activa.estado.replace("_", " ")}
            </span>
          </div>
          {/* Domicilio del paciente 🏠 + tu posición 🧑‍⚕️ */}
          <TrackMap
            home={{ lat: feed.activa.lat, lng: feed.activa.lng }}
            pro={feed.pos}
            className="h-44"
          />
          <div className="text-sm space-y-1">
            <p><b>Paciente:</b> {feed.activa.para_terceros ? feed.activa.paciente_nombre : feed.activa.paciente}</p>
            <p><b>Dirección:</b> {feed.activa.direccion}</p>
            {feed.activa.referencia && <p><b>Referencia:</b> {feed.activa.referencia}</p>}
            <p><b>Motivo:</b> {feed.activa.motivo}</p>
            <p><b>Tarifa:</b> ${Number(feed.activa.tarifa_final).toFixed(2)}</p>
          </div>
          <ChatPanel
            requestId={feed.activa.id}
            autorTipo="profesional"
            titulo={feed.activa.para_terceros ? feed.activa.paciente_nombre ?? "Paciente" : feed.activa.paciente}
          />
          {feed.activa.estado === "asignada" && (
            <button onClick={() => action(feed.activa!.id, "iniciar_camino")}
              className="w-full rounded-xl bg-[#0b3b39] text-white py-3 font-semibold">
              🚗 Iniciar trayecto
            </button>
          )}
          {feed.activa.estado === "en_camino" && (
            <>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${feed.activa.lat},${feed.activa.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full rounded-xl border border-[#8fbcb6] text-brand py-3 font-semibold text-center"
              >
                🧭 Navegar con Google Maps
              </a>
              <button onClick={() => action(feed.activa!.id, "llegue")}
                className="w-full rounded-xl bg-[#0b3b39] text-white py-3 font-semibold">
                📍 Llegué al domicilio
              </button>
            </>
          )}
          {feed.activa.estado === "en_atencion" && (
            <button onClick={() => action(feed.activa!.id, "finalizar")}
              className="w-full rounded-xl bg-brand text-white py-3 font-semibold">
              ✅ Finalizar atención
            </button>
          )}
        </section>
      )}

      {/* -------- Urgentes (broadcast por olas) -------- */}
      <section className="space-y-2">
        <h2 className="font-bold text-sm text-[#4a5a56]">
          ⚡ Urgentes cerca de ti ({feed.urgentes.length})
        </h2>
        {feed.urgentes.length === 0 && (
          <p className="text-sm text-inkmuted/70">Sin solicitudes urgentes por ahora.</p>
        )}
        {feed.urgentes.map((u) => (
          <div key={u.id} className="rounded-2xl border-[1.5px] border-[#f0b7ab] bg-white shadow-[0_6px_18px_rgba(232,96,76,0.10)] p-4 space-y-2">
            <div className="flex justify-between">
              <div className="font-semibold">{u.icono} {u.especialidad}</div>
              <div className="text-lg font-bold">${Number(u.tarifa_ofertada).toFixed(2)}</div>
            </div>
            <p className="text-sm text-[#33413e]">{u.motivo}</p>
            <div className="text-xs text-inkmuted">
              📍 {u.direccion} · a {Number(u.distancia_km).toFixed(1)} km · ola {u.ola}
              {u.paciente_edad != null && ` · paciente ${u.paciente_edad} años`}
            </div>
            {u.requisitos.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {u.requisitos.map((r) => (
                  <span key={r} className="text-xs bg-white border border-amber-200 rounded-full px-2 py-0.5">{r}</span>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button onClick={() => action(u.id, "rechazar_urgente")}
                className="rounded-xl border border-sandline py-2.5 text-sm">
                Rechazar
              </button>
              <button onClick={() => action(u.id, "aceptar_urgente")}
                className="rounded-xl bg-brand text-white py-2.5 text-sm font-semibold">
                Aceptar servicio
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* -------- Programadas (modelo postulación) -------- */}
      <section className="space-y-2">
        <h2 className="font-bold text-sm text-[#4a5a56]">
          📅 Programadas de tu especialidad ({feed.programadas.length})
        </h2>
        {feed.programadas.length === 0 && (
          <p className="text-sm text-inkmuted/70">No hay solicitudes programadas abiertas.</p>
        )}
        {feed.programadas.map((s) => (
          <div key={s.id} className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-4 space-y-2">
            <div className="flex justify-between">
              <div className="font-semibold">{s.icono} {s.especialidad}</div>
              <div className="text-lg font-bold">${Number(s.tarifa_ofertada).toFixed(2)}</div>
            </div>
            <p className="text-sm text-[#33413e]">{s.motivo}</p>
            <div className="text-xs text-inkmuted">
              📍 {s.direccion}
              {s.distancia_km != null && ` · a ${s.distancia_km} km`}
              {s.programado_para &&
                ` · ${new Date(s.programado_para).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" })}`}
            </div>
            {s.mi_oferta_estado === "enviada" ? (
              <div className="rounded-xl bg-brand-tint border border-[#cfe2de] p-2.5 text-sm text-brand-dark text-center">
                Tu oferta de ${Number(s.mi_oferta_monto).toFixed(2)} fue enviada. Esperando al paciente…
              </div>
            ) : (
              <button onClick={() => setBidFor(s)}
                className="w-full rounded-xl bg-ink text-white py-2.5 text-sm font-semibold">
                Aceptar tarifa u ofertar
              </button>
            )}
          </div>
        ))}
      </section>

      </>)}

      {bidFor && (
        <BidModal
          card={bidFor}
          onClose={() => setBidFor(null)}
          onSubmit={async (monto, mensaje) => {
            setError(null);
            const res = await fetch(`/api/requests/${bidFor.id}/bids`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                professional_id: proId,
                monto_propuesto: monto,
                mensaje: mensaje || undefined,
              }),
            });
            if (!res.ok) setError((await res.json()).error ?? "Error");
            setBidFor(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function BidModal({
  card, onClose, onSubmit,
}: {
  card: ScheduledCard;
  onClose: () => void;
  onSubmit: (monto: number, mensaje: string) => void;
}) {
  const [monto, setMonto] = useState(card.tarifa_ofertada);
  const [mensaje, setMensaje] = useState("");
  return (
    <div className="fixed inset-0 z-20 bg-black/40 flex items-end justify-center" onClick={onClose}>
      <div
        className="bg-white rounded-t-3xl w-full max-w-lg p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center">
          <h3 className="font-bold">Tu oferta</h3>
          <button onClick={onClose} className="text-inkmuted/70">✕</button>
        </div>
        <p className="text-sm text-inkmuted">
          El paciente ofrece <b>${Number(card.tarifa_ofertada).toFixed(2)}</b>. Puedes aceptar
          ese valor o contraofertar dentro de la banda permitida
          (${Number(card.piso_tarifa).toFixed(2)} – ${Number(card.techo_tarifa).toFixed(2)}).
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => setMonto((m) => Math.max(card.piso_tarifa, +(m - 1).toFixed(2)))}
            className="h-10 w-10 rounded-full border border-sandline text-lg"
          >−</button>
          <div className="font-display text-4xl font-bold tabular-nums">${monto.toFixed(2)}</div>
          <button
            onClick={() => setMonto((m) => Math.min(card.techo_tarifa, +(m + 1).toFixed(2)))}
            className="h-10 w-10 rounded-full border border-sandline text-lg"
          >+</button>
        </div>
        <input
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          placeholder="Mensaje al paciente (opcional)"
          className="w-full rounded-xl border border-sandline p-3 text-sm"
        />
        <button
          onClick={() => onSubmit(monto, mensaje)}
          className="w-full rounded-2xl bg-[#0b3b39] text-white py-3.5 font-semibold"
        >
          Enviar oferta
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- Ganancias -- */
type Earnings = {
  servicios: number; bruto: number; comision: number; neto: number;
  movimientos: {
    id: string; codigo: string; especialidad: string; icono: string;
    tarifa_final: number | null; comision: number | null;
    metodo: string | null; completada_at: string | null; tipo_servicio: string;
  }[];
};

function EarningsView({ proId }: { proId: string }) {
  const [data, setData] = useState<Earnings | null>(null);

  useEffect(() => {
    fetch(`/api/pro/earnings?professional_id=${proId}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, [proId]);

  if (!data) return <p className="text-center text-inkmuted/70 py-10">Cargando…</p>;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0b3b39] text-white p-5">
        <div className="text-xs font-medium text-[#8fbcb6]">Neto a recibir</div>
        <div className="font-display text-4xl font-extrabold tabular-nums mt-1">
          ${data.neto.toFixed(2)}
        </div>
        <div className="flex gap-4 mt-2 text-xs font-semibold text-[#9ec3bd]">
          <span>{data.servicios} servicio{data.servicios !== 1 ? "s" : ""}</span>
          <span>Bruto ${data.bruto.toFixed(2)}</span>
        </div>
      </div>
      <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-4 flex justify-between text-sm">
        <span className="text-inkmuted">Comisión de plataforma (18%)</span>
        <span className="font-bold">− ${data.comision.toFixed(2)}</span>
      </div>
      <h2 className="font-bold text-sm text-[#4a5a56]">Movimientos</h2>
      {data.movimientos.length === 0 && (
        <p className="text-sm text-inkmuted/70">Aún no tienes servicios completados.</p>
      )}
      <div className="space-y-2">
        {data.movimientos.map((m) => (
          <div key={m.id} className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-3.5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-tint grid place-items-center text-lg">{m.icono}</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate">{m.especialidad} · {m.codigo}</div>
              <div className="text-xs text-inkmuted">
                {m.completada_at ? new Date(m.completada_at).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                {m.metodo ? ` · ${m.metodo}` : " · pago pendiente"}
                {m.comision != null && ` · comisión $${m.comision.toFixed(2)}`}
              </div>
            </div>
            <span className="font-display font-bold text-brand">
              +${((m.tarifa_final ?? 0) - (m.comision ?? 0)).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
