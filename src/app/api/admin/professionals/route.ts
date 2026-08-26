import { NextRequest, NextResponse } from "next/server";
import { one, q } from "@/lib/db";

/* Gestión de profesionales: listado con métricas + suspender / reactivar. */

export async function GET() {
  const rows = await q(
    `SELECT p.id, p.nombre, p.telefono, p.estado_verificacion, p.disponible,
            p.anios_experiencia, p.calificacion_promedio AS rating,
            p.total_servicios, p.registro_senescyt, p.created_at,
            s.nombre AS especialidad, s.icono,
            COALESCE(sum(pay.neto_profesional),0) AS neto_total,
            COALESCE(sum(pay.comision),0) AS comision_total
       FROM professionals p
       JOIN specialties s ON s.id = p.specialty_id
       LEFT JOIN service_requests r ON r.professional_id = p.id
        AND r.estado IN ('completada','calificada')
       LEFT JOIN payments pay ON pay.request_id = r.id
      GROUP BY p.id, s.nombre, s.icono
      ORDER BY p.total_servicios DESC, p.created_at DESC`,
  );
  return NextResponse.json(rows);
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { professional_id, accion } = body;
  if (!professional_id || !["suspender", "reactivar"].includes(accion))
    return NextResponse.json({ error: "Acción inválida" }, { status: 400 });

  if (accion === "suspender") {
    const r = await one(
      `UPDATE professionals
          SET estado_verificacion='suspendido', disponible=0
        WHERE id=$1 RETURNING id`,
      [professional_id],
    );
    if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
    return NextResponse.json({ ok: true, estado: "suspendido" });
  }

  // Reactivar: vuelve a 'aprobado' solo si todas las credenciales lo están.
  const stats = await one<{ total: number; aprobadas: number }>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE status_validacion='aprobado') AS aprobadas
       FROM credential_verifications WHERE professional_id=$1`,
    [professional_id],
  );
  const estado =
    stats && stats.total > 0 && stats.aprobadas === stats.total
      ? "aprobado"
      : "en_revision";
  // Suspender puso disponible=0: al volver a 'aprobado' hay que devolverlo al
  // matching, o queda aprobado pero invisible para siempre (broadcastWave
  // exige disponible=1) y sin forma de corregirlo desde la app.
  await q(
    `UPDATE professionals
        SET estado_verificacion=$2,
            disponible = CASE WHEN $2='aprobado' THEN 1 ELSE disponible END
      WHERE id=$1`,
    [professional_id, estado],
  );
  return NextResponse.json({ ok: true, estado });
}
