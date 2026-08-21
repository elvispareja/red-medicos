import { NextRequest, NextResponse } from "next/server";
import { one, q } from "@/lib/db";
import { advanceWaves, logEvent } from "@/lib/matching/engine";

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

  const r = await one<Record<string, unknown>>(
    `SELECT r.*, r.tarifa_recomendada::float AS tarifa_recomendada,
            r.piso_tarifa::float AS piso_tarifa,
            r.techo_tarifa::float AS techo_tarifa,
            r.tarifa_ofertada::float AS tarifa_ofertada,
            r.tarifa_final::float AS tarifa_final,
            s.nombre AS especialidad, s.icono
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
      WHERE r.id = $1`,
    [id],
  );
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });

  // Prueba social: cuántos profesionales están viendo la solicitud
  const social = await one<{ notificados: number; vieron: number }>(
    `SELECT count(*)::int AS notificados,
            count(*) FILTER (WHERE estado='visto')::int AS vieron
       FROM broadcast_targets WHERE request_id=$1`,
    [id],
  );

  // Ofertas (programado)
  const bids = await q(
    `SELECT b.id, b.monto_propuesto::float AS monto_propuesto, b.mensaje,
            b.eta_minutos, b.estado, b.created_at,
            p.id AS professional_id, p.nombre, p.calificacion_promedio::float AS calificacion,
            p.total_servicios, p.anios_experiencia, p.registro_senescyt,
            p.foto_url
       FROM bids b JOIN professionals p ON p.id = b.professional_id
      WHERE b.request_id = $1 AND b.estado IN ('enviada','aceptada')
      ORDER BY b.created_at`,
    [id],
  );

  // Profesional asignado
  let profesional = null;
  if (r.professional_id) {
    profesional = await one(
      `SELECT id, nombre, foto_url, bio, anios_experiencia, registro_senescyt,
              registro_acess, calificacion_promedio::float AS calificacion,
              total_servicios, telefono, lat, lng
         FROM professionals WHERE id=$1`,
      [r.professional_id as string],
    );
  }

  return NextResponse.json({ ...r, social, bids, profesional });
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
