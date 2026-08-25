import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { one, q } from "@/lib/db";
import { logEvent } from "@/lib/matching/engine";

const Rate = z.object({
  autor_tipo: z.enum(["paciente", "profesional"]),
  estrellas: z.number().int().min(1).max(5),
  comentario: z.string().max(500).optional(),
});

/** POST /api/requests/:id/rating — calificación bidireccional */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const parsed = Rate.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const d = parsed.data;

  const r = await one<{ estado: string; professional_id: string | null }>(
    `SELECT estado, professional_id FROM service_requests WHERE id=$1`,
    [id],
  );
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
  if (!["completada", "calificada"].includes(r.estado))
    return NextResponse.json(
      { error: "Sólo se califica un servicio completado." },
      { status: 409 },
    );

  try {
    await q(
      `INSERT INTO ratings (id, request_id, autor_tipo, estrellas, comentario)
       VALUES ($1,$2,$3,$4,$5)`,
      [randomUUID(), id, d.autor_tipo, d.estrellas, d.comentario ?? null],
    );
  } catch {
    return NextResponse.json({ error: "Ya calificaste este servicio." }, { status: 409 });
  }

  // El promedio del profesional se actualiza con la calificación del paciente
  if (d.autor_tipo === "paciente" && r.professional_id) {
    await q(
      `UPDATE professionals SET
         calificacion_promedio = ROUND(
           (calificacion_promedio * total_calificaciones + $2)
           / (total_calificaciones + 1), 2),
         total_calificaciones = total_calificaciones + 1
       WHERE id=$1`,
      [r.professional_id, d.estrellas],
    );
  }

  // Si ambos calificaron → estado final 'calificada'
  const n = await one<{ n: number }>(
    `SELECT count(*) AS n FROM ratings WHERE request_id=$1`,
    [id],
  );
  if (n!.n >= 2)
    await q(
      `UPDATE service_requests SET estado='calificada' WHERE id=$1 AND estado='completada'`,
      [id],
    );

  await logEvent(id, "calificacion", d.autor_tipo, null, { estrellas: d.estrellas });
  return NextResponse.json({ ok: true }, { status: 201 });
}
