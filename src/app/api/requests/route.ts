import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { one, q, shortCode } from "@/lib/db";
import { computeBand, validateOffer } from "@/lib/matching/pricing";
import {
  startBroadcast, logEvent, URGENT_TTL_MIN, SCHEDULED_TTL_HOURS,
} from "@/lib/matching/engine";

const CreateRequest = z.object({
  patient_id: z.string().uuid(),
  specialty_id: z.string().min(1),
  tipo_servicio: z.enum(["urgente", "programado"]),
  // Rango Ecuador continental + insular. El mensaje va explícito porque el
  // texto por defecto de Zod ("Too big: expected number to be <=2") no le dice
  // nada al paciente.
  lat: z.number().min(-5).max(2, { message: "Red Médicos aún opera sólo en Ecuador." })
        .min(-5, { message: "Red Médicos aún opera sólo en Ecuador." }),
  lng: z.number().min(-82, { message: "Red Médicos aún opera sólo en Ecuador." })
        .max(-75, { message: "Red Médicos aún opera sólo en Ecuador." }),
  direccion: z.string().min(5),
  referencia: z.string().optional(),
  para_terceros: z.boolean().default(false),
  paciente_nombre: z.string().optional(),
  paciente_edad: z.number().int().min(0).max(120).optional(),
  motivo: z.string().min(5).max(2000),
  requisitos: z.array(z.string()).default([]),
  programado_para: z.string().datetime({ offset: true }).optional(),
  tarifa_ofertada: z.number().positive(),
  consentimiento_lopdp: z.literal(true, {
    message: "Debes aceptar el tratamiento de datos de salud (LOPDP) para continuar.",
  }),
});

/** POST /api/requests — crear y publicar una solicitud */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = CreateRequest.safeParse(body);
  if (!parsed.success)
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  const d = parsed.data;

  if (d.tipo_servicio === "programado" && !d.programado_para)
    return NextResponse.json(
      { error: "Una solicitud programada requiere fecha y hora." },
      { status: 400 },
    );

  // La sesión del MVP vive en localStorage: si la BD se resembró, el navegador
  // puede traer un patient_id huérfano. Sin esto la INSERT revienta por clave
  // foránea y el paciente recibe un 500 vacío que la UI no sabe explicar.
  const paciente = await one<{ id: string }>(
    `SELECT id FROM users WHERE id=$1`,
    [d.patient_id],
  );
  if (!paciente)
    return NextResponse.json(
      {
        error: "Tu sesión ya no es válida. Vuelve a iniciar sesión.",
        code: "sesion_invalida",
      },
      { status: 401 },
    );

  const spec = await one<{
    tarifa_base: string; tarifa_minima: string; recargo_urgencia: string;
    permite_urgencia: boolean;
  }>(
    `SELECT tarifa_base, tarifa_minima, recargo_urgencia, permite_urgencia
       FROM specialties WHERE id=$1 AND activo=1`,
    [d.specialty_id],
  );
  if (!spec)
    return NextResponse.json({ error: "Especialidad no válida." }, { status: 400 });
  if (d.tipo_servicio === "urgente" && !spec.permite_urgencia)
    return NextResponse.json(
      { error: "Esta especialidad no admite servicio inmediato." },
      { status: 400 },
    );

  // Banda de precios protegida (PRD §2.B)
  const band = computeBand(
    {
      tarifa_base: Number(spec.tarifa_base),
      tarifa_minima: Number(spec.tarifa_minima),
      recargo_urgencia: Number(spec.recargo_urgencia),
    },
    d.tipo_servicio,
  );
  const offerError = validateOffer(band, d.tarifa_ofertada);
  if (offerError) return NextResponse.json({ error: offerError }, { status: 422 });

  const ttlMs =
    d.tipo_servicio === "urgente"
      ? URGENT_TTL_MIN * 60_000
      : SCHEDULED_TTL_HOURS * 3_600_000;
  const expira = new Date(Date.now() + ttlMs).toISOString();

  const row = await one<{ id: string; codigo: string }>(
    `INSERT INTO service_requests
       (id, codigo, patient_id, specialty_id, tipo_servicio, lat, lng, direccion,
        referencia, para_terceros, paciente_nombre, paciente_edad, motivo,
        requisitos, programado_para, expira_at, tarifa_recomendada, piso_tarifa,
        techo_tarifa, tarifa_ofertada, consentimiento_lopdp, consentimiento_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,1,datetime('now'))
     RETURNING id, codigo`,
    [
      randomUUID(), shortCode(), d.patient_id, d.specialty_id, d.tipo_servicio, d.lat, d.lng,
      d.direccion, d.referencia ?? null, d.para_terceros ? 1 : 0,
      d.paciente_nombre ?? null, d.paciente_edad ?? null, d.motivo,
      JSON.stringify(d.requisitos), d.programado_para ?? null, expira,
      band.recomendada, band.piso, band.techo, d.tarifa_ofertada,
    ],
  );

  await logEvent(row!.id, "creada", "paciente", d.patient_id, {
    tipo: d.tipo_servicio,
  });

  // Urgente → primera ola de broadcast inmediata
  if (d.tipo_servicio === "urgente") await startBroadcast(row!.id);

  return NextResponse.json(
    { id: row!.id, codigo: row!.codigo, banda: band },
    { status: 201 },
  );
}

/** GET /api/requests?patient_id=... — historial del paciente */
export async function GET(req: NextRequest) {
  const patientId = req.nextUrl.searchParams.get("patient_id");
  if (!patientId)
    return NextResponse.json({ error: "patient_id requerido" }, { status: 400 });
  const rows = await q(
    `SELECT r.id, r.codigo, r.tipo_servicio, r.estado, r.direccion, r.motivo,
            r.tarifa_ofertada AS tarifa_ofertada,
            r.tarifa_final AS tarifa_final,
            r.created_at, r.programado_para,
            s.nombre AS especialidad, s.icono,
            p.nombre AS profesional_nombre
       FROM service_requests r
       JOIN specialties s ON s.id = r.specialty_id
       LEFT JOIN professionals p ON p.id = r.professional_id
      WHERE r.patient_id = $1
      ORDER BY r.created_at DESC LIMIT 50`,
    [patientId],
  );
  return NextResponse.json(rows);
}
