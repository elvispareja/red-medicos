import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { one, q } from "@/lib/db";

/* Chat del servicio. Solo está abierto mientras la solicitud está activa
   (asignada / en_camino / en_atencion) — al cerrar el servicio, el canal
   se cierra (protección LOPDP: no queda un canal permanente). */

const ACTIVOS = ["asignada", "en_camino", "en_atencion"];

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const rows = await q(
    `SELECT id, autor_tipo, texto, created_at
       FROM messages WHERE request_id=$1 ORDER BY created_at`,
    [id],
  );
  return NextResponse.json(rows);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const texto = typeof body.texto === "string" ? body.texto.trim().slice(0, 500) : "";
  if (!texto || !["paciente", "profesional"].includes(body.autor_tipo))
    return NextResponse.json({ error: "Mensaje inválido" }, { status: 400 });

  const r = await one<{ estado: string }>(
    `SELECT estado FROM service_requests WHERE id=$1`,
    [id],
  );
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
  if (!ACTIVOS.includes(r.estado))
    return NextResponse.json(
      { error: "El chat solo está disponible durante el servicio." },
      { status: 409 },
    );

  const rows = await q(
    `INSERT INTO messages (id, request_id, autor_tipo, texto)
     VALUES ($1,$2,$3,$4) RETURNING id, autor_tipo, texto, created_at`,
    [randomUUID(), id, body.autor_tipo, texto],
  );
  return NextResponse.json(rows[0]);
}
