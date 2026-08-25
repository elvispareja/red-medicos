import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { one, q } from "@/lib/db";

/* Login OTP (MVP): el código se devuelve en la respuesta (codigo_demo)
   porque no hay SMS todavía. En Laravel esto se sustituye por
   /auth/otp/request + /auth/otp/verify con JWT (ver docs/plan-backend-laravel/05). */

const TEL = /^(\+593|0)9\d{8}$/;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { accion, rol } = body;
  const telefono = String(body.telefono ?? "").replace(/\s/g, "");

  if (!["paciente", "profesional", "admin"].includes(rol))
    return NextResponse.json({ error: "Rol inválido" }, { status: 400 });
  if (!TEL.test(telefono))
    return NextResponse.json({ error: "Teléfono inválido (formato 09XXXXXXXX)" }, { status: 400 });

  if (accion === "solicitar") {
    const codigo = String(Math.floor(100000 + Math.random() * 900000));
    await q(
      `INSERT INTO otp_codes (id, telefono, codigo, rol, expira_at)
       VALUES ($1,$2,$3,$4, datetime('now','+5 minutes'))`,
      [randomUUID(), telefono, codigo, rol],
    );
    // codigo_demo: solo mientras no hay SMS real
    return NextResponse.json({ ok: true, expira_en: 300, codigo_demo: codigo });
  }

  if (accion === "verificar") {
    const codigo = String(body.codigo ?? "").trim();
    const otp = await one<{ id: string }>(
      `SELECT id FROM otp_codes
        WHERE telefono=$1 AND rol=$2 AND codigo=$3
          AND consumido=0 AND expira_at > datetime('now')
        ORDER BY created_at DESC LIMIT 1`,
      [telefono, rol, codigo],
    );
    if (!otp)
      return NextResponse.json({ error: "Código incorrecto o expirado" }, { status: 401 });
    await q(`UPDATE otp_codes SET consumido=1 WHERE id=$1`, [otp.id]);

    if (rol === "paciente") {
      let user = await one(
        `SELECT id, nombre, telefono, direccion_frecuente, lat_frecuente, lng_frecuente
           FROM users WHERE telefono=$1`,
        [telefono],
      );
      if (!user) {
        const nombre = String(body.nombre ?? "").trim();
        if (!nombre)
          return NextResponse.json({ error: "nombre_requerido" }, { status: 422 });
        const rows = await q(
          `INSERT INTO users (id, nombre, telefono, direccion_frecuente, lat_frecuente, lng_frecuente)
           VALUES ($1,$2,$3,'', -0.1907, -78.4867)
           RETURNING id, nombre, telefono, direccion_frecuente, lat_frecuente, lng_frecuente`,
          [randomUUID(), nombre, telefono],
        );
        user = rows[0];
      }
      return NextResponse.json({ rol, user });
    }

    if (rol === "profesional") {
      const pro = await one(
        `SELECT p.id, p.nombre, p.telefono, p.estado_verificacion, p.disponible,
                p.calificacion_promedio AS calificacion,
                s.nombre AS especialidad, s.icono
           FROM professionals p JOIN specialties s ON s.id=p.specialty_id
          WHERE p.telefono=$1`,
        [telefono],
      );
      if (!pro)
        return NextResponse.json(
          { error: "No existe un profesional con ese teléfono. El registro de profesionales se hace por el equipo (MVP)." },
          { status: 404 },
        );
      return NextResponse.json({ rol, user: pro });
    }

    // admin (MVP): cualquier teléfono válido con OTP correcto entra;
    // producción: solo admins sembrados.
    return NextResponse.json({ rol, user: { nombre: "Soporte", telefono } });
  }

  return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
}
