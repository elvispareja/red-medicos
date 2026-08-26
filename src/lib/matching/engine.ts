/**
 * Motor de Matching Híbrido (PRD §2)
 *
 * URGENTE  → broadcast por olas geográficas (3 km → 5 km → 8 km).
 *            El primer profesional aprobado y disponible que acepta, gana.
 * PROGRAMADO → la solicitud queda visible para todos los profesionales
 *            aprobados de la especialidad; ellos aceptan la tarifa del
 *            paciente o contraofertan dentro de la banda; el paciente elige.
 *
 * Las olas avanzan de forma "lazy": cada consulta de estado (polling del
 * paciente o feed del profesional) invoca advanceWaves(); si pasaron
 * WAVE_SECONDS desde la última ola, se amplía el radio. Esto evita
 * necesitar un job scheduler en el MVP — en producción se mueve a un
 * worker (BullMQ / pg_cron) sin cambiar la lógica.
 */
import { randomUUID } from "crypto";
import { q, one } from "@/lib/db";

export const WAVE_RADII_KM = [3, 5, 8];
export const WAVE_SECONDS = 40;              // tiempo entre olas
export const URGENT_TTL_MIN = 30;            // vida de una solicitud urgente
export const SCHEDULED_TTL_HOURS = 24;       // vida de una solicitud programada

/** Distancia haversine en km (suficiente para radios urbanos del MVP;
 *  en producción con PostGIS: ST_DWithin sobre geography). */
export function distanceKm(
  aLat: number, aLng: number, bLat: number, bLng: number,
): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

interface UrgentRequest {
  id: string;
  specialty_id: string;
  lat: number;
  lng: number;
  estado: string;
  tipo_servicio: string;
  ola_actual: number;
  ola_actualizada_at: string | null;
  expira_at: string;
}

/** Crea la primera ola de broadcast para una solicitud urgente recién publicada. */
export async function startBroadcast(requestId: string) {
  await broadcastWave(requestId, 1);
}

/** Amplía el radio si corresponde; expira la solicitud si se agotó el TTL. */
export async function advanceWaves(requestId: string) {
  const req = await one<UrgentRequest>(
    `SELECT id, specialty_id, lat, lng, estado, tipo_servicio, ola_actual,
            ola_actualizada_at, expira_at
       FROM service_requests WHERE id = $1`,
    [requestId],
  );
  if (!req || req.estado !== "publicada") return;

  // ¿Expiró?
  if (new Date(req.expira_at).getTime() < Date.now()) {
    await q(
      `UPDATE service_requests
          SET estado='expirada', motivo_cierre='Sin cobertura disponible en la zona'
        WHERE id=$1 AND estado='publicada'`,
      [requestId],
    );
    await logEvent(requestId, "expirada", "sistema", null, {});
    return;
  }

  if (req.tipo_servicio !== "urgente") return;

  const last = req.ola_actualizada_at
    ? new Date(req.ola_actualizada_at).getTime()
    : 0;
  const due = Date.now() - last > WAVE_SECONDS * 1000;
  if (due && req.ola_actual < WAVE_RADII_KM.length) {
    await broadcastWave(requestId, req.ola_actual + 1);
  }
}

async function broadcastWave(requestId: string, ola: number) {
  const req = await one<UrgentRequest>(
    `SELECT id, specialty_id, lat, lng, estado, tipo_servicio, ola_actual,
            ola_actualizada_at, expira_at
       FROM service_requests WHERE id = $1`,
    [requestId],
  );
  if (!req || req.estado !== "publicada") return;

  const radio = WAVE_RADII_KM[Math.min(ola, WAVE_RADII_KM.length) - 1];

  // Candidatos: aprobados, disponibles, de la especialidad, con ubicación.
  const candidatos = await q<{
    id: string; lat: number; lng: number;
  }>(
    `SELECT p.id, p.lat, p.lng
       FROM professionals p
      WHERE p.specialty_id = $1
        AND p.estado_verificacion = 'aprobado'
        AND p.disponible = 1
        AND p.lat IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM broadcast_targets bt
                         WHERE bt.request_id = $2 AND bt.professional_id = p.id)`,
    [req.specialty_id, requestId],
  );

  let added = 0;
  for (const c of candidatos) {
    const d = distanceKm(req.lat, req.lng, c.lat, c.lng);
    if (d <= radio) {
      await q(
        `INSERT INTO broadcast_targets (id, request_id, professional_id, ola, distancia_km)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [randomUUID(), requestId, c.id, ola, Math.round(d * 100) / 100],
      );
      added++;
    }
  }

  await q(
    `UPDATE service_requests SET ola_actual=$2, ola_actualizada_at=datetime('now') WHERE id=$1`,
    [requestId, ola],
  );
  await logEvent(requestId, "ola_avanzada", "sistema", null, { ola, radio, notificados: added });
}

/**
 * Aceptación atómica (lógica DiDi: el primero gana).
 * El UPDATE condicional `AND estado='publicada' AND professional_id IS NULL`
 * garantiza que sólo un profesional puede quedarse con la solicitud aunque
 * dos acepten a la vez.
 */
export async function acceptUrgent(
  requestId: string,
  professionalId: string,
): Promise<{ ok: boolean; error?: string }> {
  const prof = await one<{ estado_verificacion: string }>(
    `SELECT estado_verificacion FROM professionals WHERE id=$1`,
    [professionalId],
  );
  if (!prof || prof.estado_verificacion !== "aprobado")
    return { ok: false, error: "Profesional no habilitado." };

  // Sólo puede aceptar quien fue convocado por una ola de broadcast: eso ya
  // garantiza especialidad correcta, disponibilidad y radio (broadcastWave),
  // y evita que un tercero se adjudique la solicitud conociendo su id.
  const convocado = await one<{ estado: string }>(
    `SELECT estado FROM broadcast_targets
      WHERE request_id=$1 AND professional_id=$2`,
    [requestId, professionalId],
  );
  if (!convocado)
    return { ok: false, error: "Esta solicitud no está disponible para ti." };
  if (convocado.estado === "rechazado")
    return { ok: false, error: "Ya rechazaste esta solicitud." };

  // El EXISTS va dentro del UPDATE para que la comprobación siga siendo
  // atómica: dos aceptaciones simultáneas no pueden colisionar.
  const updated = await q<{ id: string }>(
    `UPDATE service_requests
        SET estado='asignada', professional_id=$2, asignada_at=datetime('now'),
            tarifa_final=tarifa_ofertada
      WHERE id=$1 AND estado='publicada' AND professional_id IS NULL
        AND EXISTS (SELECT 1 FROM broadcast_targets bt
                     WHERE bt.request_id=$1 AND bt.professional_id=$2
                       AND bt.estado IN ('notificado','visto'))
      RETURNING id`,
    [requestId, professionalId],
  );
  if (updated.length === 0)
    return { ok: false, error: "La solicitud ya fue tomada por otro profesional." };

  await q(
    `UPDATE broadcast_targets SET estado='aceptado'
      WHERE request_id=$1 AND professional_id=$2`,
    [requestId, professionalId],
  );
  await q(
    `UPDATE broadcast_targets SET estado='vencido'
      WHERE request_id=$1 AND professional_id<>$2 AND estado IN ('notificado','visto')`,
    [requestId, professionalId],
  );
  await logEvent(requestId, "asignada", "profesional", professionalId, {});
  return { ok: true };
}

/**
 * Selección de oferta (lógica inDrive: el paciente elige) — también atómica.
 */
export async function acceptBid(
  requestId: string,
  bidId: string,
): Promise<{ ok: boolean; error?: string }> {
  const bid = await one<{ id: string; professional_id: string; monto_propuesto: number; estado: string }>(
    `SELECT id, professional_id, monto_propuesto, estado
       FROM bids WHERE id=$1 AND request_id=$2`,
    [bidId, requestId],
  );
  if (!bid || bid.estado !== "enviada")
    return { ok: false, error: "La oferta ya no está disponible." };

  const updated = await q<{ id: string }>(
    `UPDATE service_requests
        SET estado='asignada', professional_id=$2, asignada_at=datetime('now'), tarifa_final=$3
      WHERE id=$1 AND estado='publicada' AND professional_id IS NULL
      RETURNING id`,
    [requestId, bid.professional_id, bid.monto_propuesto],
  );
  if (updated.length === 0)
    return { ok: false, error: "La solicitud ya no está disponible." };

  await q(`UPDATE bids SET estado='aceptada' WHERE id=$1`, [bidId]);
  await q(
    `UPDATE bids SET estado='rechazada' WHERE request_id=$1 AND id<>$2 AND estado='enviada'`,
    [requestId, bidId],
  );
  await logEvent(requestId, "oferta_aceptada", "paciente", null, { bidId });
  return { ok: true };
}

/** Transiciones válidas de la máquina de estados (PRD §5). */
const TRANSITIONS: Record<string, string[]> = {
  publicada: ["asignada", "cancelada", "expirada"],
  asignada: ["en_camino", "cancelada"],
  en_camino: ["en_atencion", "cancelada"],
  en_atencion: ["completada"],
  completada: ["calificada"],
};

export async function transition(
  requestId: string,
  from: string,
  to: string,
  actorTipo: string,
  actorId: string | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!TRANSITIONS[from]?.includes(to))
    return { ok: false, error: `Transición inválida: ${from} → ${to}` };
  const extra =
    to === "completada" ? ", completada_at=datetime('now')" : "";
  const rows = await q<{ id: string }>(
    `UPDATE service_requests SET estado=$3${extra} WHERE id=$1 AND estado=$2 RETURNING id`,
    [requestId, from, to],
  );
  if (rows.length === 0) return { ok: false, error: "Estado cambió, recarga." };
  await logEvent(requestId, to, actorTipo, actorId, {});
  return { ok: true };
}

export async function logEvent(
  requestId: string,
  tipo: string,
  actorTipo: string,
  actorId: string | null,
  detalle: Record<string, unknown>,
) {
  await q(
    `INSERT INTO request_events (id, request_id, tipo, actor_tipo, actor_id, detalle)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [randomUUID(), requestId, tipo, actorTipo, actorId, JSON.stringify(detalle)],
  );
}
