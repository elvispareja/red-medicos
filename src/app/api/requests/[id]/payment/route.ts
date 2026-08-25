import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { one, q } from "@/lib/db";
import { logEvent } from "@/lib/matching/engine";

/* Pago del servicio (MVP demo).
   'tarjeta'  → simula el flujo Payphone/Kushki (en producción: SDK real).
   'efectivo' → registra el cobro directo al profesional para el recibo.
   La comisión (18%) ya fue calculada al finalizar; aquí se liquida. */

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const metodo = body.metodo;
  if (!["tarjeta", "efectivo"].includes(metodo))
    return NextResponse.json({ error: "Método de pago inválido" }, { status: 400 });

  const r = await one<{
    estado: string;
    tarifa_final: number | null;
    comision_plataforma: number | null;
  }>(
    `SELECT estado, tarifa_final AS tarifa_final,
            comision_plataforma AS comision_plataforma
       FROM service_requests WHERE id=$1`,
    [id],
  );
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
  if (!["completada", "calificada"].includes(r.estado) || r.tarifa_final == null)
    return NextResponse.json(
      { error: "La atención aún no está finalizada." },
      { status: 409 },
    );

  const ya = await one(`SELECT id FROM payments WHERE request_id=$1`, [id]);
  if (ya) return NextResponse.json({ error: "Este servicio ya está pagado." }, { status: 409 });

  const monto = r.tarifa_final;
  const comision = r.comision_plataforma ?? +(monto * 0.18).toFixed(2);
  const rows = await q<{ id: string }>(
    `INSERT INTO payments (id, request_id, metodo, monto, comision, neto_profesional, proveedor)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      randomUUID(), id, metodo, monto, comision, +(monto - comision).toFixed(2),
      metodo === "tarjeta" ? "payphone_demo" : "efectivo",
    ],
  );
  await logEvent(id, "pago_registrado", "paciente", null, { metodo, monto });
  return NextResponse.json({ ok: true, id: rows[0].id });
}
