import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { computeBand } from "@/lib/matching/pricing";

export async function GET() {
  const rows = await q<{
    id: string; nombre: string; descripcion: string; icono: string;
    tarifa_base: string; tarifa_minima: string; recargo_urgencia: string;
    permite_urgencia: boolean; duracion_min: number;
  }>(
    `SELECT id, nombre, descripcion, icono, tarifa_base, tarifa_minima,
            recargo_urgencia, permite_urgencia, duracion_min
       FROM specialties WHERE activo = true ORDER BY orden`,
  );
  const data = rows.map((s) => {
    const t = {
      tarifa_base: Number(s.tarifa_base),
      tarifa_minima: Number(s.tarifa_minima),
      recargo_urgencia: Number(s.recargo_urgencia),
    };
    return {
      ...s,
      tarifa_base: t.tarifa_base,
      banda_programado: computeBand(t, "programado"),
      banda_urgente: computeBand(t, "urgente"),
    };
  });
  return NextResponse.json(data);
}
