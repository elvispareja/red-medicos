-- ============================================================================
-- Red Médicos — Esquema MVP (PostgreSQL)
-- Corre en PGlite (Postgres 18 embebido) en desarrollo y en cualquier
-- Postgres gestionado (Neon / Supabase / RDS) en producción sin cambios.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Catálogo de especialidades y su tarifario base
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS specialties (
  id                TEXT PRIMARY KEY,            -- 'medico_general'
  nombre            TEXT NOT NULL,
  descripcion       TEXT NOT NULL,
  icono             TEXT NOT NULL,
  tarifa_base       NUMERIC(10,2) NOT NULL,      -- USD, visita dentro de zona base
  tarifa_km         NUMERIC(10,2) NOT NULL DEFAULT 0.80,
  tarifa_minima     NUMERIC(10,2) NOT NULL,      -- piso absoluto
  recargo_urgencia  NUMERIC(4,2)  NOT NULL DEFAULT 1.25,
  permite_urgencia  BOOLEAN NOT NULL DEFAULT true,
  duracion_min      INTEGER NOT NULL DEFAULT 45,
  activo            BOOLEAN NOT NULL DEFAULT true,
  orden             INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- Pacientes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              TEXT NOT NULL,
  telefono            TEXT NOT NULL UNIQUE,
  email               TEXT,
  direccion_frecuente TEXT,
  lat_frecuente       DOUBLE PRECISION,
  lng_frecuente       DOUBLE PRECISION,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Profesionales de la salud
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS professionals (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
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
  calificacion_promedio NUMERIC(3,2) NOT NULL DEFAULT 0,
  total_calificaciones  INTEGER NOT NULL DEFAULT 0,
  total_servicios       INTEGER NOT NULL DEFAULT 0,
  disponible            BOOLEAN NOT NULL DEFAULT false,
  lat                   DOUBLE PRECISION,
  lng                   DOUBLE PRECISION,
  ubicacion_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prof_matching
  ON professionals (specialty_id, estado_verificacion, disponible);

-- ---------------------------------------------------------------------------
-- Verificación de credenciales (backoffice) — requisito regulatorio ACESS/MSP
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS credential_verifications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id   UUID NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  tipo_documento    TEXT NOT NULL
    CHECK (tipo_documento IN ('cedula','titulo_senescyt','registro_acess','certificado_colegio')),
  numero_documento  TEXT,
  archivo_url       TEXT,
  status_validacion TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status_validacion IN ('pendiente','aprobado','rechazado')),
  nota_revision     TEXT,
  revisado_por      TEXT,
  revisado_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cred_prof   ON credential_verifications (professional_id);
CREATE INDEX IF NOT EXISTS idx_cred_status ON credential_verifications (status_validacion);

-- ---------------------------------------------------------------------------
-- Solicitudes de servicio
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS service_requests (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo                TEXT NOT NULL UNIQUE,      -- legible: RM-4F2A
  patient_id            UUID NOT NULL REFERENCES users(id),
  specialty_id          TEXT NOT NULL REFERENCES specialties(id),

  tipo_servicio         TEXT NOT NULL CHECK (tipo_servicio IN ('urgente','programado')),
  estado                TEXT NOT NULL DEFAULT 'publicada'
    CHECK (estado IN ('borrador','publicada','asignada','en_camino','en_atencion',
                      'completada','calificada','cancelada','expirada')),

  lat                   DOUBLE PRECISION NOT NULL,
  lng                   DOUBLE PRECISION NOT NULL,
  direccion             TEXT NOT NULL,
  referencia            TEXT,

  para_terceros         BOOLEAN NOT NULL DEFAULT false,
  paciente_nombre       TEXT,
  paciente_edad         INTEGER,
  paciente_telefono     TEXT,

  -- Datos clínicos (CATEGORÍA SENSIBLE — LOPDP)
  motivo                TEXT NOT NULL,
  requisitos            JSONB NOT NULL DEFAULT '[]',
  adjuntos              JSONB NOT NULL DEFAULT '[]',
  consentimiento_lopdp  BOOLEAN NOT NULL DEFAULT false,
  consentimiento_at     TIMESTAMPTZ,

  programado_para       TIMESTAMPTZ,
  expira_at             TIMESTAMPTZ NOT NULL,

  -- Banda de precios protegida
  tarifa_recomendada    NUMERIC(10,2) NOT NULL,
  piso_tarifa           NUMERIC(10,2) NOT NULL,   -- 85% de la recomendada
  techo_tarifa          NUMERIC(10,2) NOT NULL,   -- 130% de la recomendada
  tarifa_ofertada       NUMERIC(10,2) NOT NULL,
  tarifa_final          NUMERIC(10,2),
  comision_plataforma   NUMERIC(10,2),

  professional_id       UUID REFERENCES professionals(id),
  ola_actual            INTEGER NOT NULL DEFAULT 0,
  ola_actualizada_at    TIMESTAMPTZ,
  motivo_cierre         TEXT,

  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  asignada_at           TIMESTAMPTZ,
  completada_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_req_patient ON service_requests (patient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_req_feed    ON service_requests (estado, specialty_id, tipo_servicio);
CREATE INDEX IF NOT EXISTS idx_req_prof    ON service_requests (professional_id, estado);

-- ---------------------------------------------------------------------------
-- Ofertas de profesionales (sólo servicios programados)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bids (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id        UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  professional_id   UUID NOT NULL REFERENCES professionals(id),
  monto_propuesto   NUMERIC(10,2) NOT NULL,
  mensaje           TEXT,
  eta_minutos       INTEGER,
  estado            TEXT NOT NULL DEFAULT 'enviada'
    CHECK (estado IN ('enviada','aceptada','rechazada','retirada','expirada')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, professional_id)
);

CREATE INDEX IF NOT EXISTS idx_bid_request ON bids (request_id, estado);

-- ---------------------------------------------------------------------------
-- Broadcast por olas (sólo urgente): a quién se le ofreció, cuándo y qué pasó
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS broadcast_targets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  professional_id UUID NOT NULL REFERENCES professionals(id),
  ola             INTEGER NOT NULL,
  distancia_km    NUMERIC(6,2) NOT NULL,
  estado          TEXT NOT NULL DEFAULT 'notificado'
    CHECK (estado IN ('notificado','visto','aceptado','rechazado','vencido')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, professional_id)
);

CREATE INDEX IF NOT EXISTS idx_bt_prof ON broadcast_targets (professional_id, estado);

-- ---------------------------------------------------------------------------
-- Calificación bidireccional
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ratings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  autor_tipo      TEXT NOT NULL CHECK (autor_tipo IN ('paciente','profesional')),
  estrellas       INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, autor_tipo)
);

-- ---------------------------------------------------------------------------
-- Bitácora de auditoría — trazabilidad de accesos a datos de salud (LOPDP)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS request_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id   UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  tipo         TEXT NOT NULL,
  actor_tipo   TEXT,
  actor_id     TEXT,
  detalle      JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ev_request ON request_events (request_id, created_at);

-- ---------------------------------------------------------------------------
-- OTP (MVP: el código se muestra en pantalla; producción: SMS vía Twilio/etc.)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_codes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  telefono    TEXT NOT NULL,
  codigo      TEXT NOT NULL,
  rol         TEXT NOT NULL CHECK (rol IN ('paciente','profesional','admin')),
  expira_at   TIMESTAMPTZ NOT NULL,
  consumido   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_otp_tel ON otp_codes (telefono, consumido);
