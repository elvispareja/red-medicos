import { NextRequest, NextResponse } from "next/server";
import { one } from "@/lib/db";

/**
 * POST /api/pro/availability — el profesional se pone en línea o fuera.
 *
 * Sin esto no había ninguna forma de volver a estar disponible: sólo el
 * backoffice bajaba la bandera al suspender, y broadcastWave exige
 * disponible=1 para convocar a alguien.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { professional_id, disponible } = body;
  if (!professional_id || typeof disponible !== "boolean")
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  const prof = await one<{ estado_verificacion: string }>(
    `SELECT estado_verificacion FROM professionals WHERE id=$1`,
    [professional_id],
  );
  if (!prof) return NextResponse.json({ error: "No existe" }, { status: 404 });
  if (prof.estado_verificacion !== "aprobado")
    return NextResponse.json(
      { error: "Sólo un profesional aprobado puede ponerse en línea." },
      { status: 403 },
    );

  await one(
    `UPDATE professionals SET disponible=$2 WHERE id=$1 RETURNING id`,
    [professional_id, disponible ? 1 : 0],
  );
  return NextResponse.json({ ok: true, disponible });
}
