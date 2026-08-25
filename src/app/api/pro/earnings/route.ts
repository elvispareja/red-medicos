import { NextRequest, NextResponse } from "next/server";
import { q } from "@/lib/db";

/* Ganancias del profesional: servicios completados, bruto, comisión 18% y neto. */

export async function GET(req: NextRequest) {
  const proId = req.nextUrl.searchParams.get("professional_id");
  if (!proId)
    return NextResponse.json({ error: "professional_id requerido" }, { status: 400 });

  const movimientos = await q<{
    id: string; codigo: string; tipo_servicio: string; completada_at: string | null;
    tarifa_final: number | null; comision: number | null;
    especialidad: string; icono: string; metodo: string | null;
  }>(
    `SELECT r.id, r.codigo, r.tipo_servicio, r.completada_at,
            r.tarifa_final AS tarifa_final,
            COALESCE(r.comision_plataforma, r.tarifa_final*0.18, 0) AS comision,
            s.nombre AS especialidad, s.icono, p.metodo
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
       LEFT JOIN payments p ON p.request_id = r.id
      WHERE r.professional_id = $1 AND r.estado IN ('completada','calificada')
      ORDER BY r.completada_at DESC NULLS LAST
      LIMIT 30`,
    [proId],
  );

  const bruto = movimientos.reduce((a, m) => a + (m.tarifa_final ?? 0), 0);
  const comision = movimientos.reduce((a, m) => a + (m.comision ?? 0), 0);
  return NextResponse.json({
    servicios: movimientos.length,
    bruto: +bruto.toFixed(2),
    comision: +comision.toFixed(2),
    neto: +(bruto - comision).toFixed(2),
    movimientos,
  });
}
