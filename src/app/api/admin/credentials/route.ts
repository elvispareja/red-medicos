import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { one, q } from "@/lib/db";

/**
 * Backoffice de verificación de credenciales (SENESCYT / ACESS).
 * REGLA: un profesional pasa a 'aprobado' sólo cuando TODAS sus credenciales
 * están aprobadas — y sólo entonces entra al motor de matching.
 *
 * MVP sin auth de admin; producción: proteger con sesión + rol.
 */

/** GET /api/admin/credentials — cola de revisión agrupada por profesional */
export async function GET() {
  const rows = await q<Record<string, unknown> & { credenciales: string }>(
    `SELECT p.id AS professional_id, p.nombre, p.telefono, p.estado_verificacion,
            p.registro_senescyt, p.registro_acess, p.created_at,
            s.nombre AS especialidad, s.icono,
            COALESCE((
              SELECT json_group_array(json_object(
                'id', c.id, 'tipo', c.tipo_documento, 'numero', c.numero_documento,
                'status', c.status_validacion, 'nota', c.nota_revision,
                'archivo_url', c.archivo_url
              ))
              FROM (SELECT * FROM credential_verifications c
                     WHERE c.professional_id = p.id
                     ORDER BY c.created_at) c
            ), '[]') AS credenciales
       FROM professionals p
       JOIN specialties s ON s.id = p.specialty_id
      ORDER BY (p.estado_verificacion = 'pendiente') DESC, p.created_at DESC`,
  );
  const result = rows.map((r) => ({ ...r, credenciales: JSON.parse(r.credenciales) }));
  return NextResponse.json(result);
}

const Review = z.object({
  credential_id: z.string().uuid(),
  decision: z.enum(["aprobado", "rechazado"]),
  nota: z.string().max(500).optional(),
  revisor: z.string().default("admin"),
});

/** PATCH /api/admin/credentials — aprobar/rechazar un documento */
export async function PATCH(req: NextRequest) {
  const parsed = Review.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const d = parsed.data;

  const cred = await one<{ professional_id: string }>(
    `UPDATE credential_verifications
        SET status_validacion=$2, nota_revision=$3, revisado_por=$4, revisado_at=datetime('now')
      WHERE id=$1 RETURNING professional_id`,
    [d.credential_id, d.decision, d.nota ?? null, d.revisor],
  );
  if (!cred) return NextResponse.json({ error: "No existe" }, { status: 404 });

  // Recalcular el estado global del profesional
  const stats = await one<{ total: number; aprobadas: number; rechazadas: number }>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE status_validacion='aprobado') AS aprobadas,
            count(*) FILTER (WHERE status_validacion='rechazado') AS rechazadas
       FROM credential_verifications WHERE professional_id=$1`,
    [cred.professional_id],
  );
  const nuevoEstado =
    stats!.rechazadas > 0
      ? "rechazado"
      : stats!.aprobadas === stats!.total
        ? "aprobado"
        : "en_revision";
  await q(
    `UPDATE professionals SET estado_verificacion=$2 WHERE id=$1`,
    [cred.professional_id, nuevoEstado],
  );

  return NextResponse.json({ ok: true, estado_profesional: nuevoEstado });
}
