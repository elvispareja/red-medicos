# Resumen del MVP — Red Médicos
**Estado:** funcional end-to-end · 3 commits · typecheck limpio · probado por API y UI
**Correr:** `npm run dev` → http://localhost:3000 (o el puerto que indique)

---

## Módulos desarrollados

### 1. App del Paciente (`/paciente`)
| Pieza | Qué hace |
|---|---|
| **Home + Radar** | Mapa con tu ubicación (punto azul pulsante) y los **profesionales disponibles cerca** con el ícono de su especialidad (🩺💉🦵👶🧪). Posiciones anonimizadas ±150 m. Contador "N profesionales cerca de ti" |
| **Catálogo** | 6 especialidades con tarifa "desde $X" calculada de la banda |
| **Wizard 4 pasos** | ① Especialidad + Ahora/Programar → ② **Mapa "elige el punto de encuentro"** (pin fijo, GPS, dirección autocompletada por geocodificación inversa) + "para un familiar" → ③ Motivo + chips de requisitos + aviso LOPDP → ④ **Tarifa con banda protegida** (stepper ±$1, piso 85%, techo 130%) + consentimiento LOPDP obligatorio |
| **Espera** | Urgente: "Buscando (ola N de 3)" + prueba social "X profesionales revisando tu solicitud". Programado: lista de **ofertas** con credenciales, rating y precio → elegir |
| **Seguimiento** | Mapa en vivo: casa 🏠 + profesional 🧑‍⚕️ + trayecto + **"Llega en ~N min"** (el marcador se mueve, polling 3.5 s) |
| **Cierre** | Calificación con estrellas → actualiza el promedio del profesional |

### 2. App del Profesional (`/pro`)
| Pieza | Qué hace |
|---|---|
| **Login demo** | Selector de perfil (en producción: OTP SMS) |
| **Gate de verificación** | Si no está `aprobado`, ve pantalla "cuenta en verificación" y NO recibe nada |
| **Radar de pacientes** | Mapa con **él en el centro (punto azul)** y las solicitudes alrededor: ⚡ urgentes que le llegaron por ola, 📅 programadas de su especialidad |
| **Urgentes** | Tarjetas con motivo, distancia, ola, tarifa → **Aceptar** (el primero gana, atómico) / Rechazar |
| **Programadas** | Tarjetas con banda de precios → **aceptar tarifa del paciente o contraofertar** dentro de la banda (modal con stepper) |
| **Servicio activo** | Mapa con domicilio del paciente 🏠 + su posición 🧑‍⚕️, datos del caso, **"Navegar con Google Maps"**, y botones de transición: Iniciar trayecto → Llegué → Finalizar |

### 3. Backoffice (`/admin`)
- Cola de verificación de credenciales (cédula, título SENESCYT, registro ACESS)
- Aprobar/rechazar documento por documento (rechazo pide motivo)
- Regla: el profesional pasa a `aprobado` **solo cuando TODAS sus credenciales están aprobadas** — recién ahí entra al matching

### 4. Motor de matching (`src/lib/matching/`)
- **Urgente (lógica DiDi):** broadcast por olas geográficas **3 → 5 → 8 km** cada 40 s; primero que acepta gana (UPDATE atómico, sin dobles asignaciones)
- **Programado (lógica inDrive protegida):** paciente propone → profesionales contraofertan → paciente elige. **Banda protegida: piso 85% / techo 130%** de la tarifa recomendada, validada en servidor para ambos lados
- Máquina de estados con transiciones validadas + bitácora de auditoría (`request_events`) para trazabilidad LOPDP
- Comisión de plataforma 18% registrada al finalizar

### 5. Base de datos (SQLite embebido — node:sqlite)
11 tablas + `messages` y `payments`: `specialties, users, professionals, credential_verifications, service_requests, bids, broadcast_targets, ratings, request_events, otp_codes, messages, payments`. Fase MVP: SQLite vía `node:sqlite` (sin dependencias nuevas); la migración a Laravel + Postgres queda para más adelante, ver `docs/plan-backend-laravel/`.

### 5. Login OTP (los 3 roles)
- `/login` con selector de rol: teléfono → código de 6 dígitos (tabla `otp_codes`, expira 5 min, un solo uso) → sesión en localStorage
- Paciente nuevo: pide nombre y crea la cuenta; profesional: debe existir (alta por el equipo); admin: cualquier OTP válido (MVP)
- Sin SMS aún: el código se muestra en pantalla (`codigo_demo`); con Laravel pasa a Twilio + JWT
- Guards por rol en /paciente, /pro y /admin (redirigen a /login)

### 6. API REST (18 endpoints)
`/api/specialties · /api/requests (POST/GET) · /api/requests/:id (GET/PATCH) · /api/requests/:id/bids (POST/PATCH) · /api/requests/:id/rating · /api/requests/:id/messages (GET/POST) · /api/requests/:id/payment (POST) · /api/pro/feed · /api/pro/actions · /api/pro/earnings · /api/pros/nearby · /api/admin/credentials (GET/PATCH) · /api/admin/stats · /api/admin/requests (GET/PATCH) · /api/admin/professionals (GET/PATCH) · /api/admin/finance · /api/session`

### 7. Chat + Pagos (demo)
- **Chat en servicio** (`messages`): paciente ↔ profesional, solo mientras la solicitud está activa (asignada/en_camino/en_atencion); polling 3 s; se cierra al finalizar (LOPDP)
- **Pago al finalizar** (`payments`): tarjeta (simula Payphone) o efectivo; comisión 18% liquidada como `neto_profesional`; el paciente paga antes de calificar
- **Ganancias del profesional**: pestaña "Ganancias" con neto, bruto, comisión y movimientos

### 8. Backoffice completo (5 secciones)
- **Dashboard**: KPIs en vivo (activas, GMV, comisión, pros en línea, rating), demanda por especialidad, actividad reciente (auto-refresh 10 s)
- **Operaciones**: todas las solicitudes con filtros por estado, datos de contacto y cancelación por soporte (queda en el historial de eventos)
- **Profesionales**: métricas por profesional (rating, servicios, neto, comisión) + suspender/reactivar (reactivar re-valida credenciales)
- **Credenciales**: cola de revisión SENESCYT/ACESS (igual que antes)
- **Finanzas**: GMV, comisión 18%, tarjeta vs efectivo, liquidaciones por profesional (transferir neto / cobrar comisión de efectivos) y últimos pagos
- Pendiente para producción: auth de admin (sesión + rol)

---

## Mapas según el rol (paridad DiDi/inDrive)

| Rol | Qué ve en el mapa |
|---|---|
| **Paciente** | Profesionales disponibles cerca (radar anónimo) · pin para fijar su domicilio · profesional acercándose en vivo con ETA |
| **Profesional** | Pacientes/solicitudes cerca (⚡📅) con él al centro · domicilio del paciente en servicio activo · navegación real |

---

## Guion de prueba del flujo completo (2 pestañas)

**Flujo A — Urgente (motor DiDi):**
1. `/paciente` → radar con profesionales → *Médico General* → **⚡ Ahora**
2. Mueve el pin en el mapa → motivo → tarifa (prueba bajar de $37.19: te bloquea) → consentimiento → publicar
3. Pantalla de espera: "ola 1 de 3", "N profesionales revisando"
4. Otra pestaña: `/pro` → *Dra. María Sánchez* → radar muestra la ⚡ → **Aceptar**
5. Iniciar trayecto → en `/paciente` el 🧑‍⚕️ avanza hacia la 🏠 con ETA
6. Llegué → Finalizar → el paciente califica ⭐⭐⭐⭐⭐

**Flujo B — Programado (motor inDrive protegido):**
1. `/paciente` → *Enfermería* → **📅 Programar** (fecha/hora) → publicar con $20
2. `/pro` como *Lcda. Paola Tituaña* → acepta $20 · cambia a *Lcdo. Jorge Cadena* → contraoferta $24 (prueba $30: bloqueado por techo $26)
3. `/paciente`: dos ofertas con rating y SENESCYT → elige una → la otra se rechaza sola

**Flujo C — Backoffice:**
1. `/pro` como *Dr. Nuevo Postulante* → "cuenta en verificación", sin acceso
2. `/admin` → aprobar sus 2 credenciales → `en_revision` → `aprobado`
3. Ahora sí aparece en el radar del paciente y recibe solicitudes

---

## Pendiente para producción
1. Auth OTP por SMS (tabla lista; falta Twilio + sesiones firmadas)
2. Postgres gestionado + PostGIS (`ST_DWithin`)
3. GPS real del profesional (la API ya tiene el shape `pos {lat,lng,eta_min}`)
4. Pagos (Payphone/Kushki/Datafast) + retención de comisión
5. Subida de archivos (credenciales/adjuntos clínicos) a storage cifrado
6. Push/WebSocket en lugar de polling · worker para olas y expiraciones
7. Login y roles en el backoffice · rate-limiting · auditoría de accesos (LOPDP)
