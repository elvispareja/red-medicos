import { NextRequest, NextResponse } from "next/server";
import { q } from "@/lib/db";

/**
 * POST /api/pro/demo-relocate — SÓLO PARA LA DEMO.
 *
 * Los profesionales del seed viven en el centro de Quito. Si quien prueba la
 * app está en otro sitio, su GPS real queda fuera de las olas (3/5/8 km) y no
 * se convoca a nadie: la solicitud expira "sin cobertura". Esto los reparte
 * alrededor del punto indicado para poder recorrer el flujo con ubicación real.
 *
 * En producción este endpoint no existe: la posición la reporta el GPS de cada
 * profesional vía /api/pro/location.
 */
export async function POST(req: NextRequest) {
  const { lat, lng } = await req.json().catch(() => ({}));
  if (typeof lat !== "number" || typeof lng !== "number")
    return NextResponse.json({ error: "lat y lng requeridos" }, { status: 400 });

  const pros = await q<{ id: string }>(
    `SELECT id FROM professionals
      WHERE estado_verificacion='aprobado' ORDER BY created_at`,
  );

  // Reparto en espiral: entre ~0.3 y ~2 km del punto, para que el radar del
  // paciente muestre varios puntos separados y no todos encimados.
  const R = 111; // km por grado de latitud
  for (let i = 0; i < pros.length; i++) {
    const ang = (i / Math.max(pros.length, 1)) * 2 * Math.PI;
    const distKm = 0.3 + (i % 4) * 0.55;
    const dLat = (distKm / R) * Math.cos(ang);
    const dLng = (distKm / (R * Math.cos((lat * Math.PI) / 180))) * Math.sin(ang);
    await q(
      `UPDATE professionals SET lat=$2, lng=$3, ubicacion_at=datetime('now') WHERE id=$1`,
      [pros[i].id, lat + dLat, lng + dLng],
    );
  }

  return NextResponse.json({ ok: true, reubicados: pros.length });
}
