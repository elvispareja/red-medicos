import { NextRequest, NextResponse } from "next/server";
import { one, q } from "@/lib/db";
import { advanceWaves, distanceKm, logEvent } from "@/lib/matching/engine";

const SPEED_KMH = 30;        // velocidad urbana simulada del trayecto
const MIN_TRAVEL_SEC = 120;  // trayecto nunca dura menos de 2 min (demo)

/**
 * Posición "en vivo" del profesional para el mapa de seguimiento.
 * MVP: se interpola su avance desde su base hasta el domicilio según el tiempo
 * transcurrido desde que marcó "en camino". En producción esto se reemplaza por
 * GPS real del dispositivo del profesional (mismo shape de respuesta).
 */
async function proPosition(
  requestId: string,
  estado: string,
  home: { lat: number; lng: number },
  base: { lat: number | null; lng: number | null },
): Promise<{ lat: number; lng: number; eta_min: number | null } | null> {
  if (base.lat == null || base.lng == null)
    return { lat: home.lat, lng: home.lng, eta_min: null };

  if (estado === "asignada") {
    const dist = distanceKm(base.lat, base.lng, home.lat, home.lng);
    const travelSec = Math.max(MIN_TRAVEL_SEC, (dist / SPEED_KMH) * 3600);
    return { lat: base.lat, lng: base.lng, eta_min: Math.ceil(travelSec / 60) };
  }
  if (estado === "en_camino") {
    const ev = await one<{ created_at: string }>(
      `SELECT created_at FROM request_events
        WHERE request_id=$1 AND tipo='en_camino'
        ORDER BY created_at DESC LIMIT 1`,
      [requestId],
    );
    const start = ev ? new Date(ev.created_at).getTime() : Date.now();
    const dist = distanceKm(base.lat, base.lng, home.lat, home.lng);
    const travelSec = Math.max(MIN_TRAVEL_SEC, (dist / SPEED_KMH) * 3600);
    const frac = Math.min((Date.now() - start) / (travelSec * 1000), 0.97);
    return {
      lat: base.lat + (home.lat - base.lat) * frac,
      lng: base.lng + (home.lng - base.lng) * frac,
      eta_min: Math.max(1, Math.ceil(((1 - frac) * travelSec) / 60)),
    };
  }
  // en_atencion / completada / calificada → ya está en el domicilio
  return { lat: home.lat, lng: home.lng, eta_min: 0 };
}

/**
 * GET /api/requests/:id — estado vivo de la solicitud.
 * El polling del paciente dispara el avance de olas (lazy scheduler del MVP).
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  await advanceWaves(id); // avanza olas / expira si corresponde

  const r = await one<Record<string, unknown> & { requisitos: string; adjuntos: string }>(
    `SELECT r.*, s.nombre AS especialidad, s.icono
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
      WHERE r.id = $1`,
    [id],
  );
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
  (r as unknown as Record<string, unknown>).requisitos = JSON.parse(r.requisitos ?? "[]");
  (r as unknown as Record<string, unknown>).adjuntos = JSON.parse(r.adjuntos ?? "[]");

  // Prueba social: cuántos profesionales están viendo la solicitud
  const social = await one<{ notificados: number; vieron: number }>(
    `SELECT count(*) AS notificados,
            count(*) FILTER (WHERE estado='visto') AS vieron
       FROM broadcast_targets WHERE request_id=$1`,
    [id],
  );

  // Ofertas (programado)
  const bids = await q(
    `SELECT b.id, b.monto_propuesto AS monto_propuesto, b.mensaje,
            b.eta_minutos, b.estado, b.created_at,
            p.id AS professional_id, p.nombre, p.calificacion_promedio AS calificacion,
            p.total_servicios, p.anios_experiencia, p.registro_senescyt,
            p.foto_url
       FROM bids b JOIN professionals p ON p.id = b.professional_id
      WHERE b.request_id = $1 AND b.estado IN ('enviada','aceptada')
      ORDER BY b.created_at`,
    [id],
  );

  // Profesional asignado (+ posición en vivo para el mapa de seguimiento)
  let profesional = null;
  if (r.professional_id) {
    const p = await one<Record<string, unknown> & { lat: number | null; lng: number | null }>(
      `SELECT id, nombre, foto_url, bio, anios_experiencia, registro_senescyt,
              registro_acess, calificacion_promedio AS calificacion,
              total_servicios, telefono, lat, lng
         FROM professionals WHERE id=$1`,
      [r.professional_id as string],
    );
    if (p) {
      const pos = await proPosition(
        id,
        r.estado as string,
        { lat: r.lat as number, lng: r.lng as number },
        { lat: p.lat, lng: p.lng },
      );
      profesional = { ...p, pos };
    }
  }

  // Pago registrado (si existe)
  const pago = await one(
    `SELECT metodo, monto AS monto, created_at FROM payments WHERE request_id=$1`,
    [id],
  );

  return NextResponse.json({ ...r, social, bids, profesional, pago });
}

/**
 * PATCH /api/requests/:id — { action: "cancelar" } (lado paciente)
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  if (body.action === "cancelar") {
    const rows = await q<{ id: string }>(
      `UPDATE service_requests
          SET estado='cancelada', motivo_cierre='Cancelada por el paciente'
        WHERE id=$1 AND estado IN ('publicada','asignada')
        RETURNING id`,
      [id],
    );
    if (rows.length === 0)
      return NextResponse.json(
        { error: "Ya no se puede cancelar en este estado." },
        { status: 409 },
      );
    await q(
      `UPDATE bids SET estado='expirada' WHERE request_id=$1 AND estado='enviada'`,
      [id],
    );
    await logEvent(id, "cancelada", "paciente", null, {});
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Acción no soportada" }, { status: 400 });
}
