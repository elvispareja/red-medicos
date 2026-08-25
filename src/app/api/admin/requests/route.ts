import { NextRequest, NextResponse } from "next/server";
import { q } from "@/lib/db";
import { logEvent } from "@/lib/matching/engine";

/* Operaciones: listado de solicitudes con filtro por estado + cancelación admin. */

export async function GET(req: NextRequest) {
  const estado = req.nextUrl.searchParams.get("estado");
  const rows = await q(
    `SELECT r.id, r.codigo, r.tipo_servicio, r.estado, r.direccion, r.created_at,
            r.tarifa_ofertada AS tarifa_ofertada,
            r.tarifa_final AS tarifa_final,
            s.nombre AS especialidad, s.icono,
            u.nombre AS paciente, u.telefono AS paciente_tel,
            pr.nombre AS profesional,
            p.metodo AS pago_metodo
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
       JOIN users u ON u.id = r.patient_id
       LEFT JOIN professionals pr ON pr.id = r.professional_id
       LEFT JOIN payments p ON p.request_id = r.id
      WHERE ($1 IS NULL OR
             CASE $1
               WHEN 'activas' THEN r.estado IN ('publicada','asignada','en_camino','en_atencion')
               WHEN 'completadas' THEN r.estado IN ('completada','calificada')
               ELSE r.estado = $1
             END)
      ORDER BY r.created_at DESC LIMIT 100`,
    [estado],
  );
  return NextResponse.json(rows);
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (body.accion !== "cancelar" || !body.request_id)
    return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
  const rows = await q<{ id: string }>(
    `UPDATE service_requests
        SET estado='cancelada', motivo_cierre=$2
      WHERE id=$1 AND estado IN ('publicada','asignada','en_camino','en_atencion')
      RETURNING id`,
    [body.request_id, `Cancelada por soporte: ${body.motivo ?? "sin motivo"}`],
  );
  if (!rows[0])
    return NextResponse.json({ error: "La solicitud no está activa" }, { status: 409 });
  await logEvent(body.request_id, "cancelada_admin", "admin", null, { motivo: body.motivo });
  return NextResponse.json({ ok: true });
}
