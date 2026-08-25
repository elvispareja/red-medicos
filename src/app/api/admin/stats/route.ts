import { NextResponse } from "next/server";
import { one, q } from "@/lib/db";

/* KPIs + actividad para el dashboard del backoffice. */

export async function GET() {
  const kpis = await one<{
    solicitudes_hoy: number; activas: number; completadas: number;
    canceladas: number; expiradas: number;
    gmv: number; comision: number;
    pros_aprobados: number; pros_pendientes: number; pros_online: number;
    pacientes: number; rating: number | null;
  }>(
    `SELECT
       (SELECT count(*) FROM service_requests WHERE date(created_at) = date('now')) AS solicitudes_hoy,
       (SELECT count(*) FROM service_requests WHERE estado IN ('publicada','asignada','en_camino','en_atencion')) AS activas,
       (SELECT count(*) FROM service_requests WHERE estado IN ('completada','calificada')) AS completadas,
       (SELECT count(*) FROM service_requests WHERE estado='cancelada') AS canceladas,
       (SELECT count(*) FROM service_requests WHERE estado='expirada') AS expiradas,
       COALESCE((SELECT sum(monto) FROM payments WHERE estado='pagado'),0) AS gmv,
       COALESCE((SELECT sum(comision) FROM payments WHERE estado='pagado'),0) AS comision,
       (SELECT count(*) FROM professionals WHERE estado_verificacion='aprobado') AS pros_aprobados,
       (SELECT count(*) FROM professionals WHERE estado_verificacion IN ('pendiente','en_revision')) AS pros_pendientes,
       (SELECT count(*) FROM professionals WHERE disponible=1 AND estado_verificacion='aprobado') AS pros_online,
       (SELECT count(*) FROM users) AS pacientes,
       (SELECT avg(estrellas) FROM ratings) AS rating`,
  );

  const porEspecialidad = await q(
    `SELECT s.nombre, s.icono, count(r.id) AS solicitudes,
            COALESCE(sum(r.tarifa_final) FILTER (WHERE r.estado IN ('completada','calificada')),0) AS gmv
       FROM specialties s
       LEFT JOIN service_requests r ON r.specialty_id = s.id
      GROUP BY s.id ORDER BY solicitudes DESC`,
  );

  const eventos = await q(
    `SELECT e.tipo, e.actor_tipo AS actor, e.created_at, r.codigo, s.icono
       FROM request_events e
       JOIN service_requests r ON r.id = e.request_id
       JOIN specialties s ON s.id = r.specialty_id
      ORDER BY e.created_at DESC LIMIT 12`,
  );

  return NextResponse.json({ kpis, porEspecialidad, eventos });
}
