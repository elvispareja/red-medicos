import { NextRequest, NextResponse } from "next/server";
import { q } from "@/lib/db";
import { distanceKm } from "@/lib/matching/engine";

/**
 * GET /api/pros/nearby?lat=&lng=[&specialty_id=]
 * Radar anónimo del home del paciente (PRD §3.2): posiciones de profesionales
 * disponibles cercanos, SIN identidad y con la ubicación desplazada
 * (~±150 m, offset determinístico por id) para no exponer su punto exacto.
 */
export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  const specialty = req.nextUrl.searchParams.get("specialty_id");
  if (!Number.isFinite(lat) || !Number.isFinite(lng))
    return NextResponse.json({ error: "lat/lng requeridos" }, { status: 400 });

  const rows = await q<{ id: string; lat: number; lng: number; icono: string }>(
    `SELECT p.id, p.lat, p.lng, s.icono
       FROM professionals p JOIN specialties s ON s.id = p.specialty_id
      WHERE p.estado_verificacion='aprobado' AND p.disponible=true
        AND p.lat IS NOT NULL
        ${specialty ? "AND p.specialty_id = $1" : ""}`,
    specialty ? [specialty] : [],
  );

  const pros = rows
    .filter((p) => distanceKm(lat, lng, p.lat, p.lng) <= 8)
    .map((p) => {
      // jitter determinístico por id (anonimiza pero no "baila" entre requests)
      let h = 0;
      for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const dx = (((h % 100) - 50) / 50) * 0.0015;
      const dy = ((((h >> 7) % 100) - 50) / 50) * 0.0015;
      return { lat: p.lat + dy, lng: p.lng + dx, icono: p.icono };
    });

  return NextResponse.json({ total: pros.length, pros });
}
