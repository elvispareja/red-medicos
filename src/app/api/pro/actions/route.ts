import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { one, q } from "@/lib/db";
import { acceptUrgent, transition } from "@/lib/matching/engine";
import { splitComision } from "@/lib/matching/pricing";

const Action = z.object({
  professional_id: z.string().uuid(),
  request_id: z.string().uuid(),
  action: z.enum([
    "aceptar_urgente", // lógica DiDi: el primero gana
    "rechazar_urgente",
    "iniciar_camino",  // asignada  -> en_camino
    "llegue",          // en_camino -> en_atencion
    "finalizar",       // en_atencion -> completada
  ]),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = Action.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const { professional_id, request_id, action } = parsed.data;

  if (action === "aceptar_urgente") {
    const res = await acceptUrgent(request_id, professional_id);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  if (action === "rechazar_urgente") {
    await q(
      `UPDATE broadcast_targets SET estado='rechazado'
        WHERE request_id=$1 AND professional_id=$2`,
      [request_id, professional_id],
    );
    return NextResponse.json({ ok: true });
  }

  // Transiciones del servicio en curso — sólo el profesional asignado
  const r = await one<{ estado: string; professional_id: string | null; tarifa_final: number | null }>(
    `SELECT estado, professional_id, tarifa_final::float AS tarifa_final
       FROM service_requests WHERE id=$1`,
    [request_id],
  );
  if (!r || r.professional_id !== professional_id)
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const map = {
    iniciar_camino: ["asignada", "en_camino"],
    llegue: ["en_camino", "en_atencion"],
    finalizar: ["en_atencion", "completada"],
  } as const;
  const [from, to] = map[action];
  const res = await transition(request_id, from, to, "profesional", professional_id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 });

  // Al finalizar: registrar comisión y contadores del profesional
  if (action === "finalizar" && r.tarifa_final != null) {
    const { comision } = splitComision(r.tarifa_final);
    await q(
      `UPDATE service_requests SET comision_plataforma=$2 WHERE id=$1`,
      [request_id, comision],
    );
    await q(
      `UPDATE professionals SET total_servicios = total_servicios + 1 WHERE id=$1`,
      [professional_id],
    );
  }
  return NextResponse.json({ ok: true });
}
