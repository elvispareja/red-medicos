"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RadarMap, TrackMap } from "@/components/maps";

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
  pos: { lat: number; lng: number } | null;
  urgentes: UrgentCard[]; programadas: ScheduledCard[];
  activa: ActiveService | null;
};

export default function ProApp() {
  const [pros, setPros] = useState<ProProfile[]>([]);
  const [proId, setProId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then((s) => setPros(s.profesionales));
  }, []);

  const active = pros.find((p) => p.id === proId);

  return (
    <main className="mx-auto max-w-lg min-h-screen bg-white shadow-sm">
      <div className="sticky top-0 z-10 bg-indigo-600 text-white px-4 py-3 flex items-center gap-3">
        <Link href="/" className="text-indigo-200 hover:text-white">←</Link>
        <span className="font-semibold flex-1">Red Médicos · Profesional</span>
        {active && (
          <button onClick={() => setProId(null)} className="text-xs text-indigo-200 underline">
            cambiar
          </button>
        )}
      </div>
      <div className="p-4 pb-24">
        {!proId ? (
          <ProfilePicker pros={pros} onPick={setProId} />
        ) : (
          <ProDashboard proId={proId} profile={active!} />
        )}
      </div>
    </main>
  );
}

function ProfilePicker({ pros, onPick }: { pros: ProProfile[]; onPick: (id: string) => void }) {
  return (
    <div className="space-y-3">
      <h1 className="font-bold text-lg">Ingresa con tu perfil</h1>
      <p className="text-sm text-slate-500">
        (Demo del MVP: elige un profesional. En producción esto es login con OTP.)
      </p>
      {pros.map((p) => (
        <button
          key={p.id}
          onClick={() => onPick(p.id)}
          className="w-full rounded-2xl border border-slate-200 p-4 text-left hover:border-indigo-500 transition flex items-center gap-3"
        >
          <span className="text-2xl">{p.icono}</span>
          <span className="flex-1">
            <span className="font-semibold block">{p.nombre}</span>
            <span className="text-xs text-slate-500">
              {p.especialidad} · ⭐ {Number(p.calificacion).toFixed(1)}
            </span>
          </span>
          {p.estado_verificacion === "aprobado" ? (
            <span className="text-xs text-emerald-700 bg-emerald-50 rounded-full px-2 py-1">✓ verificado</span>
          ) : (
            <span className="text-xs text-amber-700 bg-amber-50 rounded-full px-2 py-1">{p.estado_verificacion}</span>
          )}
        </button>
      ))}
    </div>
  );
}

function ProDashboard({ proId, profile }: { proId: string; profile: ProProfile }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [bidFor, setBidFor] = useState<ScheduledCard | null>(null);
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

  if (!feed) return <p className="text-center text-slate-400 py-20">Cargando…</p>;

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
        <div>
          <h1 className="font-bold">{profile.nombre}</h1>
          <p className="text-xs text-slate-500">{profile.especialidad} · disponible</p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>
      )}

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
          <p className="text-xs text-slate-500 text-center">
            Tú estás en el punto azul · ⚡ urgentes cerca de ti · 📅 programadas de tu especialidad
          </p>
        </div>
      )}

      {/* -------- Servicio activo -------- */}
      {feed.activa && (
        <section className="rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-indigo-900">Servicio en curso · {feed.activa.codigo}</h2>
            <span className="text-xs bg-indigo-600 text-white rounded-full px-2 py-1">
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
          {feed.activa.estado === "asignada" && (
            <button onClick={() => action(feed.activa!.id, "iniciar_camino")}
              className="w-full rounded-xl bg-indigo-600 text-white py-3 font-semibold">
              🚗 Iniciar trayecto
            </button>
          )}
          {feed.activa.estado === "en_camino" && (
            <>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${feed.activa.lat},${feed.activa.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full rounded-xl border border-indigo-300 text-indigo-700 py-3 font-semibold text-center"
              >
                🧭 Navegar con Google Maps
              </a>
              <button onClick={() => action(feed.activa!.id, "llegue")}
                className="w-full rounded-xl bg-indigo-600 text-white py-3 font-semibold">
                📍 Llegué al domicilio
              </button>
            </>
          )}
          {feed.activa.estado === "en_atencion" && (
            <button onClick={() => action(feed.activa!.id, "finalizar")}
              className="w-full rounded-xl bg-emerald-600 text-white py-3 font-semibold">
              ✅ Finalizar atención
            </button>
          )}
        </section>
      )}

      {/* -------- Urgentes (broadcast por olas) -------- */}
      <section className="space-y-2">
        <h2 className="font-bold text-sm text-slate-600">
          ⚡ Urgentes cerca de ti ({feed.urgentes.length})
        </h2>
        {feed.urgentes.length === 0 && (
          <p className="text-sm text-slate-400">Sin solicitudes urgentes por ahora.</p>
        )}
        {feed.urgentes.map((u) => (
          <div key={u.id} className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2">
            <div className="flex justify-between">
              <div className="font-semibold">{u.icono} {u.especialidad}</div>
              <div className="text-lg font-bold">${Number(u.tarifa_ofertada).toFixed(2)}</div>
            </div>
            <p className="text-sm text-slate-700">{u.motivo}</p>
            <div className="text-xs text-slate-500">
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
                className="rounded-xl border border-slate-300 py-2.5 text-sm">
                Rechazar
              </button>
              <button onClick={() => action(u.id, "aceptar_urgente")}
                className="rounded-xl bg-emerald-600 text-white py-2.5 text-sm font-semibold">
                Aceptar servicio
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* -------- Programadas (modelo postulación) -------- */}
      <section className="space-y-2">
        <h2 className="font-bold text-sm text-slate-600">
          📅 Programadas de tu especialidad ({feed.programadas.length})
        </h2>
        {feed.programadas.length === 0 && (
          <p className="text-sm text-slate-400">No hay solicitudes programadas abiertas.</p>
        )}
        {feed.programadas.map((s) => (
          <div key={s.id} className="rounded-2xl border border-slate-200 p-4 space-y-2">
            <div className="flex justify-between">
              <div className="font-semibold">{s.icono} {s.especialidad}</div>
              <div className="text-lg font-bold">${Number(s.tarifa_ofertada).toFixed(2)}</div>
            </div>
            <p className="text-sm text-slate-700">{s.motivo}</p>
            <div className="text-xs text-slate-500">
              📍 {s.direccion}
              {s.distancia_km != null && ` · a ${s.distancia_km} km`}
              {s.programado_para &&
                ` · ${new Date(s.programado_para).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" })}`}
            </div>
            {s.mi_oferta_estado === "enviada" ? (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-2.5 text-sm text-blue-800 text-center">
                Tu oferta de ${Number(s.mi_oferta_monto).toFixed(2)} fue enviada. Esperando al paciente…
              </div>
            ) : (
              <button onClick={() => setBidFor(s)}
                className="w-full rounded-xl bg-slate-900 text-white py-2.5 text-sm font-semibold">
                Aceptar tarifa u ofertar
              </button>
            )}
          </div>
        ))}
      </section>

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
          <button onClick={onClose} className="text-slate-400">✕</button>
        </div>
        <p className="text-sm text-slate-500">
          El paciente ofrece <b>${Number(card.tarifa_ofertada).toFixed(2)}</b>. Puedes aceptar
          ese valor o contraofertar dentro de la banda permitida
          (${Number(card.piso_tarifa).toFixed(2)} – ${Number(card.techo_tarifa).toFixed(2)}).
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => setMonto((m) => Math.max(card.piso_tarifa, +(m - 1).toFixed(2)))}
            className="h-10 w-10 rounded-full border border-slate-300 text-lg"
          >−</button>
          <div className="text-3xl font-bold tabular-nums">${monto.toFixed(2)}</div>
          <button
            onClick={() => setMonto((m) => Math.min(card.techo_tarifa, +(m + 1).toFixed(2)))}
            className="h-10 w-10 rounded-full border border-slate-300 text-lg"
          >+</button>
        </div>
        <input
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          placeholder="Mensaje al paciente (opcional)"
          className="w-full rounded-xl border border-slate-300 p-3 text-sm"
        />
        <button
          onClick={() => onSubmit(monto, mensaje)}
          className="w-full rounded-2xl bg-indigo-600 text-white py-3.5 font-semibold"
        >
          Enviar oferta
        </button>
      </div>
    </div>
  );
}
