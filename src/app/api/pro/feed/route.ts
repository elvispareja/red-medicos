import { NextRequest, NextResponse } from "next/server";
import { one, q } from "@/lib/db";
import { advanceWaves, distanceKm } from "@/lib/matching/engine";

/**
 * GET /api/pro/feed?professional_id=...
 * Bandeja del profesional:
 *  - urgentes: solicitudes en las que fue incluido por una ola de broadcast
 *  - programadas: solicitudes abiertas de su especialidad (modelo postulación)
 *  - activa: el servicio que tiene en curso, si existe
 */
export async function GET(req: NextRequest) {
  const proId = req.nextUrl.searchParams.get("professional_id");
  if (!proId)
    return NextResponse.json({ error: "professional_id requerido" }, { status: 400 });

  const pro = await one<{
    id: string; specialty_id: string; estado_verificacion: string;
    disponible: boolean; lat: number | null; lng: number | null;
  }>(
    `SELECT id, specialty_id, estado_verificacion, disponible, lat, lng
       FROM professionals WHERE id=$1`,
    [proId],
  );
  if (!pro) return NextResponse.json({ error: "No existe" }, { status: 404 });
  if (pro.estado_verificacion !== "aprobado")
    return NextResponse.json({
      verificado: false,
      disponible: !!pro.disponible,
      urgentes: [], programadas: [], activa: null,
    });

  // Avanzar olas de las urgentes publicadas de su especialidad (lazy scheduler)
  const abiertas = await q<{ id: string }>(
    `SELECT id FROM service_requests
      WHERE estado='publicada' AND tipo_servicio='urgente' AND specialty_id=$1`,
    [pro.specialty_id],
  );
  for (const r of abiertas) await advanceWaves(r.id);

  const urgentesRaw = await q<Record<string, unknown> & { requisitos: string }>(
    `SELECT r.id, r.codigo, r.direccion, r.referencia, r.motivo, r.requisitos,
            r.paciente_edad, r.para_terceros, r.lat, r.lng,
            r.tarifa_ofertada AS tarifa_ofertada, r.created_at, r.expira_at,
            bt.distancia_km AS distancia_km, bt.ola,
            s.nombre AS especialidad, s.icono
       FROM broadcast_targets bt
       JOIN service_requests r ON r.id = bt.request_id
       JOIN specialties s ON s.id = r.specialty_id
      WHERE bt.professional_id = $1
        AND bt.estado IN ('notificado','visto')
        AND r.estado = 'publicada'
      ORDER BY bt.created_at DESC`,
    [proId],
  );
  const urgentes = urgentesRaw.map((r) => ({
    ...r,
    requisitos: JSON.parse(r.requisitos) as string[],
  }));

  // Marcar como vistas (alimenta la "prueba social" del paciente)
  if (urgentes.length > 0)
    await q(
      `UPDATE broadcast_targets SET estado='visto'
        WHERE professional_id=$1 AND estado='notificado'`,
      [proId],
    );

  const programadasRaw = await q<Record<string, unknown> & { lat: number; lng: number; requisitos: string }>(
    `SELECT r.id, r.codigo, r.direccion, r.motivo, r.requisitos, r.paciente_edad,
            r.para_terceros, r.lat, r.lng, r.programado_para,
            r.tarifa_ofertada AS tarifa_ofertada,
            r.tarifa_recomendada AS tarifa_recomendada,
            r.piso_tarifa AS piso_tarifa,
            r.techo_tarifa AS techo_tarifa,
            r.created_at, s.nombre AS especialidad, s.icono,
            (SELECT b.estado FROM bids b
              WHERE b.request_id=r.id AND b.professional_id=$1
              ORDER BY b.created_at DESC LIMIT 1) AS mi_oferta_estado,
            (SELECT b.monto_propuesto FROM bids b
              WHERE b.request_id=r.id AND b.professional_id=$1
              ORDER BY b.created_at DESC LIMIT 1) AS mi_oferta_monto
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
      WHERE r.estado='publicada' AND r.tipo_servicio='programado'
        AND r.specialty_id=$2 AND r.expira_at > datetime('now')
      ORDER BY r.created_at DESC LIMIT 30`,
    [proId, pro.specialty_id],
  );
  const programadas = programadasRaw.map((r) => ({
    ...r,
    requisitos: JSON.parse(r.requisitos) as string[],
    distancia_km:
      pro.lat != null && pro.lng != null
        ? Math.round(distanceKm(pro.lat, pro.lng, r.lat, r.lng) * 10) / 10
        : null,
  }));

  const activa = await one<Record<string, unknown>>(
    `SELECT r.id, r.codigo, r.estado, r.direccion, r.referencia, r.motivo,
            r.lat, r.lng, r.paciente_nombre, r.para_terceros,
            r.tarifa_final AS tarifa_final,
            s.nombre AS especialidad, s.icono,
            u.nombre AS paciente, u.telefono AS paciente_telefono
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
       JOIN users u ON u.id = r.patient_id
      WHERE r.professional_id=$1
        AND r.estado IN ('asignada','en_camino','en_atencion')
      ORDER BY r.asignada_at DESC LIMIT 1`,
    [proId],
  );

  return NextResponse.json({
    verificado: true,
    // estado real de la bandera que usa broadcastWave para convocar
    disponible: !!pro.disponible,
    // posición del profesional para centrar su mapa de solicitudes cercanas
    pos: pro.lat != null && pro.lng != null ? { lat: pro.lat, lng: pro.lng } : null,
    urgentes,
    programadas,
    activa,
  });
}
