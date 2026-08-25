import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "crypto";

/**
 * Seed idempotente: catálogo de especialidades con tarifario (Quito, USD)
 * + datos de demostración (profesionales aprobados y un paciente) para poder
 * probar el flujo end-to-end sin registrar nada.
 */
export function seed(db: DatabaseSync) {
  const done = db.prepare("SELECT count(*) AS n FROM specialties").get() as { n: number };
  if (done.n > 0) return;

  // ---- Tarifario por especialidad (visita a domicilio, Quito) ----
  const specialties: [string, string, string, string, number, number, number][] =
    [
      // id, nombre, descripcion, icono, tarifa_base, tarifa_minima, duracion
      ["medico_general", "Médico General", "Consulta médica a domicilio por malestar general, gripes, controles", "🩺", 35, 30, 45],
      ["enfermeria", "Enfermería", "Inyecciones, curaciones, sondas, control de signos vitales", "💉", 20, 17, 30],
      ["fisioterapia", "Fisioterapia", "Rehabilitación física, terapia post-quirúrgica y del dolor", "🦵", 30, 25, 60],
      ["pediatria", "Pediatría", "Atención médica a domicilio para bebés, niños y adolescentes", "👶", 45, 38, 45],
      ["toma_muestras", "Toma de Muestras", "Muestras de laboratorio a domicilio con entrega de resultados", "🧪", 15, 12, 20],
      ["cuidado_adulto_mayor", "Cuidado Adulto Mayor", "Cuidados por horas para adultos mayores, acompañamiento", "🧓", 18, 15, 120],
    ];

  const insSpecialty = db.prepare(
    `INSERT INTO specialties (id, nombre, descripcion, icono, tarifa_base, tarifa_minima, duracion_min, orden)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  for (const [id, nombre, desc, icono, base, minima, dur] of specialties) {
    insSpecialty.run(
      id, nombre, desc, icono, base, minima, dur,
      specialties.findIndex((s) => s[0] === id),
    );
  }

  // ---- Profesionales demo (ya verificados) alrededor de Quito ----
  // Coordenadas reales de barrios de Quito para que las olas geográficas
  // (3km/5km/8km) se comporten de forma realista en la demo.
  const pros: [string, string, string, string, number, number, number, number][] =
    [
      // nombre, telefono, especialidad, registro, lat, lng, calif, años
      ["Dra. María Sánchez", "0991000001", "medico_general", "1027-2015-8641", -0.176, -78.485, 4.9, 11],
      ["Dr. Andrés Vega", "0991000002", "medico_general", "1031-2018-2210", -0.19, -78.49, 4.7, 7],
      ["Lcda. Paola Tituaña", "0991000003", "enfermeria", "ACESS-QF-33421", -0.18, -78.47, 4.8, 9],
      ["Lcdo. Jorge Cadena", "0991000004", "enfermeria", "ACESS-QF-27819", -0.21, -78.5, 4.6, 5],
      ["Ft. Gabriela Mora", "0991000005", "fisioterapia", "1044-2019-5522", -0.17, -78.48, 5.0, 6],
      ["Dra. Carla Espinoza", "0991000006", "pediatria", "1015-2012-3310", -0.2, -78.485, 4.9, 13],
      ["Tec. Luis Guamán", "0991000007", "toma_muestras", "ACESS-LB-11220", -0.185, -78.495, 4.5, 4],
    ];

  const insPro = db.prepare(
    `INSERT INTO professionals
       (id, nombre, telefono, specialty_id, documento_identidad, registro_senescyt,
        estado_verificacion, bio, anios_experiencia, calificacion_promedio,
        total_calificaciones, total_servicios, disponible, lat, lng, ubicacion_at)
     VALUES (?,?,?,?,?,?,'aprobado',?,?,?,?,?,1,?,?,datetime('now'))`,
  );
  const insCred = db.prepare(
    `INSERT INTO credential_verifications
       (id, professional_id, tipo_documento, numero_documento, status_validacion, revisado_por, revisado_at)
     VALUES (?,?,?,?,'aprobado','seed-admin',datetime('now'))`,
  );

  for (const [nombre, tel, esp, reg, lat, lng, calif, anios] of pros) {
    const id = randomUUID();
    insPro.run(
      id, nombre, tel, esp, "17" + tel.slice(2), reg,
      `Profesional de ${esp.replace(/_/g, " ")} con ${anios} años de experiencia en atención domiciliaria.`,
      anios, calif, 40 + anios * 9, 60 + anios * 12, lat, lng,
    );
    // Credenciales aprobadas en el backoffice (trazabilidad)
    for (const tipo of ["cedula", "titulo_senescyt"] as const) {
      insCred.run(randomUUID(), id, tipo, reg);
    }
  }

  // ---- Un profesional pendiente de verificación (para probar el backoffice) ----
  const pendId = randomUUID();
  db.prepare(
    `INSERT INTO professionals
       (id, nombre, telefono, specialty_id, documento_identidad, registro_senescyt, estado_verificacion, anios_experiencia)
     VALUES (?,'Dr. Nuevo Postulante','0991000099','medico_general','1799999999','1050-2024-1001','pendiente',1)`,
  ).run(pendId);
  const insCred2 = db.prepare(
    `INSERT INTO credential_verifications (id, professional_id, tipo_documento, numero_documento)
     VALUES (?,?,?,?)`,
  );
  insCred2.run(randomUUID(), pendId, "titulo_senescyt", "1050-2024-1001");
  insCred2.run(randomUUID(), pendId, "cedula", "1799999999");

  // ---- Paciente demo ----
  db.prepare(
    `INSERT INTO users (id, nombre, telefono, direccion_frecuente, lat_frecuente, lng_frecuente)
     VALUES (?,'Gabriel Paciente','0990000001','Av. Antonio José de Sucre 305, Quito',-0.1807,-78.4678)`,
  ).run(randomUUID());
}
