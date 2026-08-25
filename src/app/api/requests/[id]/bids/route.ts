import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { one, q } from "@/lib/db";
import { validateCounterOffer } from "@/lib/matching/pricing";
import { acceptBid, logEvent } from "@/lib/matching/engine";

const CreateBid = z.object({
  professional_id: z.string().uuid(),
  monto_propuesto: z.number().positive(),
  mensaje: z.string().max(300).optional(),
  eta_minutos: z.number().int().positive().optional(),
});

/** POST /api/requests/:id/bids — un profesional oferta/contraoferta (programado) */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = CreateBid.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const d = parsed.data;

  const r = await one<{
    estado: string; tipo_servicio: string; specialty_id: string;
    piso_tarifa: number; techo_tarifa: number; tarifa_recomendada: number;
  }>(
    `SELECT estado, tipo_servicio, specialty_id,
            piso_tarifa AS piso_tarifa,
            techo_tarifa AS techo_tarifa,
            tarifa_recomendada AS tarifa_recomendada
       FROM service_requests WHERE id=$1`,
    [id],
  );
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
  if (r.estado !== "publicada")
    return NextResponse.json({ error: "La solicitud ya no recibe ofertas." }, { status: 409 });
  if (r.tipo_servicio !== "programado")
    return NextResponse.json(
      { error: "Las solicitudes urgentes no reciben contraofertas: usa aceptar." },
      { status: 409 },
    );

  const prof = await one<{ estado_verificacion: string; specialty_id: string }>(
    `SELECT estado_verificacion, specialty_id FROM professionals WHERE id=$1`,
    [d.professional_id],
  );
  if (!prof || prof.estado_verificacion !== "aprobado")
    return NextResponse.json(
      { error: "Sólo profesionales con credenciales verificadas pueden ofertar." },
      { status: 403 },
    );
  if (prof.specialty_id !== r.specialty_id)
    return NextResponse.json({ error: "Especialidad no coincide." }, { status: 403 });

  // Banda protegida también para la contraoferta
  const err = validateCounterOffer(
    { recomendada: r.tarifa_recomendada, piso: r.piso_tarifa, techo: r.techo_tarifa },
    d.monto_propuesto,
  );
  if (err) return NextResponse.json({ error: err }, { status: 422 });

  const bid = await one<{ id: string }>(
    `INSERT INTO bids (id, request_id, professional_id, monto_propuesto, mensaje, eta_minutos)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (request_id, professional_id)
     DO UPDATE SET monto_propuesto=$4, mensaje=$5, eta_minutos=$6,
                   estado='enviada', created_at=datetime('now')
     RETURNING id`,
    [randomUUID(), id, d.professional_id, d.monto_propuesto, d.mensaje ?? null, d.eta_minutos ?? null],
  );
  await logEvent(id, "oferta_recibida", "profesional", d.professional_id, {
    monto: d.monto_propuesto,
  });
  return NextResponse.json({ id: bid!.id }, { status: 201 });
}

/** PATCH /api/requests/:id/bids — { bid_id } el paciente acepta una oferta */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (!body.bid_id)
    return NextResponse.json({ error: "bid_id requerido" }, { status: 400 });
  const res = await acceptBid(id, body.bid_id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 });
  return NextResponse.json({ ok: true });
}
