import { NextResponse } from "next/server";
import { one, q } from "@/lib/db";

/**
 * Sesión demo del MVP: expone el paciente seed y los profesionales para que
 * la UI funcione sin login. El siguiente paso del roadmap es sustituir esto
 * por OTP real (tabla otp_codes ya existe en el esquema).
 */
export async function GET() {
  const paciente = await one(
    `SELECT id, nombre, telefono, direccion_frecuente,
            lat_frecuente, lng_frecuente
       FROM users ORDER BY created_at LIMIT 1`,
  );
  const profesionales = await q(
    `SELECT p.id, p.nombre, p.estado_verificacion, p.disponible,
            p.calificacion_promedio::float AS calificacion,
            s.nombre AS especialidad, s.icono
       FROM professionals p JOIN specialties s ON s.id=p.specialty_id
      ORDER BY p.created_at`,
  );
  return NextResponse.json({ paciente, profesionales });
}
