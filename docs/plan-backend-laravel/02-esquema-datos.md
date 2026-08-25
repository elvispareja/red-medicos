# 02 — Esquema de datos → migraciones

Fuente de verdad: `src/lib/db/schema.sql` (13 tablas). Portar 1:1 a migraciones Laravel. Todas las PK son UUID (`$table->uuid('id')->primary()` + trait `HasUuids`). Dinero: `decimal('...', 10, 2)`. Timestamps con TZ (`timestampTz`).

## Orden de migraciones (respeta FKs)

1. `specialties` — PK TEXT (slug, ej. `medico_general`), nombre, descripcion, icono, `tarifa_base`, `tarifa_km` (default 0.80), `tarifa_minima`, `recargo_urgencia` decimal(4,2) default 1.25, `permite_urgencia` bool, `duracion_min` int, `activo` bool, `orden` int.
2. `users` (pacientes) — nombre, `telefono` unique, email nullable, direccion_frecuente, lat/lng_frecuente double nullable.
   ⚠️ En Laravel conviene UNA tabla `users` con columna `rol` (paciente/profesional/admin) para el guard JWT — ver 05. El perfil profesional vive en `professionals` con FK `user_id`.
3. `professionals` — user_id FK, nombre, telefono unique, email, specialty_id FK, documento_identidad, registro_senescyt/acess nullable, `estado_verificacion` enum-check (pendiente/en_revision/aprobado/rechazado/suspendido) default pendiente, foto_url, bio, anios_experiencia int, calificacion_promedio decimal(3,2), total_calificaciones int, total_servicios int, `disponible` bool default false, lat/lng double, ubicacion_at. Índice `(specialty_id, estado_verificacion, disponible)`.
4. `credential_verifications` — professional_id FK cascade, `tipo_documento` check (cedula/titulo_senescyt/registro_acess/certificado_colegio), numero_documento, **`archivo_url`** (imagen del documento legal — requerida para aprobar), `status_validacion` check (pendiente/aprobado/rechazado), nota_revision, revisado_por, revisado_at.
5. `service_requests` — codigo unique (RM-XXXX), patient_id FK, specialty_id FK, `tipo_servicio` (urgente/programado), `estado` check (borrador/publicada/asignada/en_camino/en_atencion/completada/calificada/cancelada/expirada) default publicada, lat/lng/direccion/referencia, para_terceros + paciente_nombre/edad/telefono, **datos clínicos sensibles**: motivo, requisitos jsonb, adjuntos jsonb, consentimiento_lopdp bool + consentimiento_at, programado_para, expira_at, banda: tarifa_recomendada/piso_tarifa/techo_tarifa/tarifa_ofertada/tarifa_final/comision_plataforma, professional_id FK nullable, ola_actual int, ola_actualizada_at, motivo_cierre, asignada_at, completada_at. Índices: `(patient_id, created_at)`, `(estado, specialty_id, tipo_servicio)`, `(professional_id, estado)`.
6. `bids` — request_id FK cascade, professional_id FK, monto_propuesto, mensaje, eta_minutos, estado check (enviada/aceptada/rechazada/retirada/expirada), **unique (request_id, professional_id)**.
7. `broadcast_targets` — request_id FK cascade, professional_id FK, ola int, distancia_km decimal(6,2), estado check (notificado/visto/aceptado/rechazado/vencido), **unique (request_id, professional_id)**.
8. `ratings` — request_id FK cascade, autor_tipo (paciente/profesional), estrellas 1-5, comentario, **unique (request_id, autor_tipo)**.
9. `request_events` — bitácora LOPDP: request_id FK cascade, tipo, actor_tipo, actor_id, detalle jsonb. Índice `(request_id, created_at)`. **Solo INSERT — nunca update/delete.**
10. `otp_codes` — telefono, codigo, rol, expira_at, consumido bool.
11. `messages` — request_id FK cascade, autor_tipo (paciente/profesional), texto, created_at. Índice `(request_id, created_at)`.
12. `payments` — request_id FK cascade **unique**, metodo (tarjeta/efectivo), monto, comision, neto_profesional, proveedor, estado (pagado/reembolsado).

## Modelos y casts clave

```php
// ServiceRequest
protected $casts = [
  'requisitos' => 'array', 'adjuntos' => 'array',
  'tarifa_recomendada' => 'decimal:2', 'piso_tarifa' => 'decimal:2',
  'techo_tarifa' => 'decimal:2', 'tarifa_ofertada' => 'decimal:2',
  'tarifa_final' => 'decimal:2', 'comision_plataforma' => 'decimal:2',
  'consentimiento_lopdp' => 'bool', 'para_terceros' => 'bool',
  'expira_at' => 'datetime', 'programado_para' => 'datetime',
];
```

Relaciones: ServiceRequest belongsTo User(paciente)/Professional/Specialty, hasMany Bids/Messages/Events, hasOne Payment y Ratings (2, por autor_tipo). Professional belongsTo Specialty, hasMany CredentialVerifications.

## Seeder demo

Replicar el seed del MVP: 4 especialidades (medico_general 31.60 / enfermeria 17.00 / fisioterapia 23.80 / pediatria 34.00), 1 paciente demo, 3-5 profesionales (mezcla aprobados/pendientes) con credenciales, ubicaciones en Quito (~-0.19, -78.49).
