import { NextRequest, NextResponse } from "next/server";
import { q } from "@/lib/db";

/* Rastro de ubicación de un profesional (todo lo registrado ese día). */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const fecha = req.nextUrl.searchParams.get("fecha"); // YYYY-MM-DD, default hoy
  const rows = await q<{ lat: number; lng: number; created_at: string; request_id: string | null }>(
    `SELECT lat, lng, created_at, request_id
       FROM location_history
      WHERE professional_id=$1 AND date(created_at) = date($2)
      ORDER BY created_at ASC`,
    [id, fecha ?? new Date().toISOString().slice(0, 10)],
  );
  return NextResponse.json(rows);
}
