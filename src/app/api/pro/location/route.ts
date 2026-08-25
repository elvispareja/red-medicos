import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { q } from "@/lib/db";

/* El profesional reporta su posición mientras está en línea/en servicio.
   Actualiza la posición actual y guarda el punto en el histórico (rastro). */

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { professional_id, lat, lng, request_id } = body;
  if (!professional_id || typeof lat !== "number" || typeof lng !== "number")
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  await q(
    `UPDATE professionals SET lat=$2, lng=$3, ubicacion_at=datetime('now') WHERE id=$1`,
    [professional_id, lat, lng],
  );
  await q(
    `INSERT INTO location_history (id, professional_id, lat, lng, request_id)
     VALUES ($1,$2,$3,$4,$5)`,
    [randomUUID(), professional_id, lat, lng, request_id ?? null],
  );
  return NextResponse.json({ ok: true });
}
