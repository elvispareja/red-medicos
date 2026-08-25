-- ============================================================================
-- Red Médicos — Esquema MVP (SQLite / node:sqlite)
-- Fase MVP: SQLite embebido (cero dependencias, node:sqlite nativo de Node 24).
-- Futuro: migración a Laravel + Postgres, ver docs/plan-backend-laravel/
-- (mismo esquema/lógica, sólo cambia el motor de almacenamiento).
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Catálogo de especialidades y su tarifario base
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS specialties (
  id                TEXT PRIMARY KEY,            -- 'medico_general'
  nombre            TEXT NOT NULL,
  descripcion       TEXT NOT NULL,
  icono             TEXT NOT NULL,
  tarifa_base       NUMERIC NOT NULL,            -- USD, visita dentro de zona base
  tarifa_km         NUMERIC NOT NULL DEFAULT 0.80,
  tarifa_minima     NUMERIC NOT NULL,            -- piso absoluto
  recargo_urgencia  NUMERIC NOT NULL DEFAULT 1.25,
  permite_urgencia  INTEGER NOT NULL DEFAULT 1,
  duracion_min      INTEGER NOT NULL DEFAULT 45,
  activo            INTEGER NOT NULL DEFAULT 1,
  orden             INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- Pacientes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                  TEXT PRIMARY KEY,
  nombre              TEXT NOT NULL,
  telefono            TEXT NOT NULL UNIQUE,
  email               TEXT,
  direccion_frecuente TEXT,
  lat_frecuente       REAL,
  lng_frecuente       REAL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Profesionales de la salud
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS professionals (
  id                    TEXT PRIMARY KEY,
  nombre                TEXT NOT NULL,
  telefono              TEXT NOT NULL UNIQUE,
  email                 TEXT,
  specialty_id          TEXT NOT NULL REFERENCES specialties(id),
  documento_identidad   TEXT NOT NULL,
  registro_senescyt     TEXT,
  registro_acess        TEXT,
  -- REGLA DE NEGOCIO: sólo 'aprobado' puede recibir solicitudes / ofertar.
  estado_verificacion   TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado_verificacion IN ('pendiente','en_revision','aprobado','rechazado','suspendido')),
  foto_url              TEXT,
  bio                   TEXT,
  anios_experiencia     INTEGER NOT NULL DEFAULT 0,
  calificacion_promedio NUMERIC NOT NULL DEFAULT 0,
  total_calificaciones  INTEGER NOT NULL DEFAULT 0,
  total_servicios       INTEGER NOT NULL DEFAULT 0,
  disponible            INTEGER NOT NULL DEFAULT 0,
  lat                   REAL,
  lng                   REAL,
  ubicacion_at          TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_prof_matching
  ON professionals (specialty_id, estado_verificacion, disponible);

-- ---------------------------------------------------------------------------
-- Rastro de ubicación del profesional (histórico, para ver dónde estuvo)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS location_history (
  id                TEXT PRIMARY KEY,
  professional_id   TEXT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  lat               REAL NOT NULL,
  lng               REAL NOT NULL,
  request_id        TEXT REFERENCES service_requests(id),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_loc_prof ON location_history (professional_id, created_at);

-- ---------------------------------------------------------------------------
-- Verificación de credenciales (backoffice) — requisito regulatorio ACESS/MSP
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS credential_verifications (
  id                TEXT PRIMARY KEY,
  professional_id   TEXT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  tipo_documento    TEXT NOT NULL
    CHECK (tipo_documento IN ('cedula','titulo_senescyt','registro_acess','certificado_colegio')),
  numero_documento  TEXT,
  archivo_url       TEXT,
  status_validacion TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status_validacion IN ('pendiente','aprobado','rechazado')),
  nota_revision     TEXT,
  revisado_por      TEXT,
  revisado_at       TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cred_prof   ON credential_verifications (professional_id);
CREATE INDEX IF NOT EXISTS idx_cred_status ON credential_verifications (status_validacion);

-- ---------------------------------------------------------------------------
-- Solicitudes de servicio
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS service_requests (
  id                    TEXT PRIMARY KEY,
  codigo                TEXT NOT NULL UNIQUE,      -- legible: RM-4F2A
  patient_id            TEXT NOT NULL REFERENCES users(id),
  specialty_id          TEXT NOT NULL REFERENCES specialties(id),

  tipo_servicio         TEXT NOT NULL CHECK (tipo_servicio IN ('urgente','programado')),
  estado                TEXT NOT NULL DEFAULT 'publicada'
    CHECK (estado IN ('borrador','publicada','asignada','en_camino','en_atencion',
                      'completada','calificada','cancelada','expirada')),

  lat                   REAL NOT NULL,
  lng                   REAL NOT NULL,
  direccion             TEXT NOT NULL,
  referencia            TEXT,

  para_terceros         INTEGER NOT NULL DEFAULT 0,
  paciente_nombre       TEXT,
  paciente_edad         INTEGER,
  paciente_telefono     TEXT,

  -- Datos clínicos (CATEGORÍA SENSIBLE — LOPDP)
  motivo                TEXT NOT NULL,
  requisitos            TEXT NOT NULL DEFAULT '[]',
  adjuntos              TEXT NOT NULL DEFAULT '[]',
  consentimiento_lopdp  INTEGER NOT NULL DEFAULT 0,
  consentimiento_at     TEXT,

  programado_para       TEXT,
  expira_at             TEXT NOT NULL,

  -- Banda de precios protegida
  tarifa_recomendada    NUMERIC NOT NULL,
  piso_tarifa           NUMERIC NOT NULL,   -- 85% de la recomendada
  techo_tarifa          NUMERIC NOT NULL,   -- 130% de la recomendada
  tarifa_ofertada       NUMERIC NOT NULL,
  tarifa_final          NUMERIC,
  comision_plataforma   NUMERIC,

  professional_id       TEXT REFERENCES professionals(id),
  ola_actual            INTEGER NOT NULL DEFAULT 0,
  ola_actualizada_at    TEXT,
  motivo_cierre         TEXT,

  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  asignada_at           TEXT,
  completada_at         TEXT
);

CREATE INDEX IF NOT EXISTS idx_req_patient ON service_requests (patient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_req_feed    ON service_requests (estado, specialty_id, tipo_servicio);
CREATE INDEX IF NOT EXISTS idx_req_prof    ON service_requests (professional_id, estado);

-- ---------------------------------------------------------------------------
-- Ofertas de profesionales (sólo servicios programados)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bids (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  professional_id   TEXT NOT NULL REFERENCES professionals(id),
  monto_propuesto   NUMERIC NOT NULL,
  mensaje           TEXT,
  eta_minutos       INTEGER,
  estado            TEXT NOT NULL DEFAULT 'enviada'
    CHECK (estado IN ('enviada','aceptada','rechazada','retirada','expirada')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (request_id, professional_id)
);

CREATE INDEX IF NOT EXISTS idx_bid_request ON bids (request_id, estado);

-- ---------------------------------------------------------------------------
-- Broadcast por olas (sólo urgente): a quién se le ofreció, cuándo y qué pasó
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS broadcast_targets (
  id              TEXT PRIMARY KEY,
  request_id      TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  professional_id TEXT NOT NULL REFERENCES professionals(id),
  ola             INTEGER NOT NULL,
  distancia_km    NUMERIC NOT NULL,
  estado          TEXT NOT NULL DEFAULT 'notificado'
    CHECK (estado IN ('notificado','visto','aceptado','rechazado','vencido')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (request_id, professional_id)
);

CREATE INDEX IF NOT EXISTS idx_bt_prof ON broadcast_targets (professional_id, estado);

-- ---------------------------------------------------------------------------
-- Calificación bidireccional
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ratings (
  id              TEXT PRIMARY KEY,
  request_id      TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  autor_tipo      TEXT NOT NULL CHECK (autor_tipo IN ('paciente','profesional')),
  estrellas       INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (request_id, autor_tipo)
);

-- ---------------------------------------------------------------------------
-- Bitácora de auditoría — trazabilidad de accesos a datos de salud (LOPDP)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS request_events (
  id           TEXT PRIMARY KEY,
  request_id   TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  tipo         TEXT NOT NULL,
  actor_tipo   TEXT,
  actor_id     TEXT,
  detalle      TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ev_request ON request_events (request_id, created_at);

-- ---------------------------------------------------------------------------
-- OTP (MVP: el código se muestra en pantalla; producción: SMS vía Twilio/etc.)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_codes (
  id          TEXT PRIMARY KEY,
  telefono    TEXT NOT NULL,
  codigo      TEXT NOT NULL,
  rol         TEXT NOT NULL CHECK (rol IN ('paciente','profesional','admin')),
  expira_at   TEXT NOT NULL,
  consumido   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_otp_tel ON otp_codes (telefono, consumido);

-- ---------------------------------------------------------------------------
-- Chat del servicio (paciente ↔ profesional, solo mientras está activo)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
  id          TEXT PRIMARY KEY,
  request_id  TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  autor_tipo  TEXT NOT NULL CHECK (autor_tipo IN ('paciente','profesional')),
  texto       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_msg_request ON messages (request_id, created_at);

-- ---------------------------------------------------------------------------
-- Pagos (MVP: 'tarjeta' simula Payphone/Kushki; 'efectivo' registra el cobro)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL UNIQUE REFERENCES service_requests(id) ON DELETE CASCADE,
  metodo            TEXT NOT NULL CHECK (metodo IN ('tarjeta','efectivo')),
  monto             NUMERIC NOT NULL,
  comision          NUMERIC NOT NULL,   -- 18% plataforma
  neto_profesional  NUMERIC NOT NULL,
  proveedor         TEXT NOT NULL DEFAULT 'demo',
  estado            TEXT NOT NULL DEFAULT 'pagado'
    CHECK (estado IN ('pagado','reembolsado')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
