# Red Médicos — MVP

Marketplace B2C que conecta pacientes con profesionales de la salud verificados
(médicos, enfermería, fisioterapia, pediatría, toma de muestras) para atención
**a domicilio** en Quito, Ecuador.

Ver el detalle de producto en [docs/PRD-MVP.md](docs/PRD-MVP.md).

## Arranque

```bash
npm install
npm run dev
```

Abre <http://localhost:3000>. No necesitas instalar ninguna base de datos:
la primera petición crea el esquema y carga datos de demostración.

| Ruta        | Qué es                                                        |
|-------------|---------------------------------------------------------------|
| `/paciente` | App del paciente: wizard de solicitud → espera → calificación |
| `/pro`      | App del profesional: urgentes por ola, programadas, servicio activo |
| `/admin`    | Backoffice: verificación de credenciales SENESCYT / ACESS     |

**Demo del flujo completo en 2 pestañas:** crea una solicitud en `/paciente`
y atiéndela desde `/pro` (elige un perfil de la misma especialidad).

## Stack

- **Next.js 16 + React 19 + Tailwind 4** — un solo repo, un solo lenguaje.
- **PGlite (PostgreSQL 18 embebido, WASM)** — Postgres real sin instalar nada;
  los datos viven en `./.data/red-medicos`. Para producción se apunta la capa
  `src/lib/db` a un Postgres gestionado (Neon/Supabase/RDS): **el SQL es idéntico**.
- **Leaflet + OpenStreetMap** — mapas sin API key ni costo. Geocodificación
  inversa best-effort con Nominatim (OSM).
- **Zod** — validación de entrada en la API.

## Mapas (patrón DiDi/inDrive)

| Dónde | Qué hace |
|---|---|
| Home paciente | **Radar anónimo**: profesionales disponibles cercanos (posición desplazada ±150 m para proteger su ubicación real) |
| Wizard "¿Dónde?" | **Elige el punto de encuentro**: pin fijo al centro, el mapa se arrastra debajo; botón "usar mi ubicación" (GPS) y dirección autocompletada por geocodificación inversa |
| Espera/servicio (paciente) | **Seguimiento en vivo**: casa 🏠 + profesional 🧑‍⚕️ + línea de trayecto + ETA. En el MVP la posición se simula server-side (interpolación a 30 km/h desde que marca "en camino"); en producción se sustituye por el GPS del dispositivo del profesional con el mismo shape de API |
| Servicio activo (profesional) | Mapa del domicilio del paciente + botón **"Navegar con Google Maps"** (deep link de navegación real) |

## Arquitectura

```
src/
├── lib/
│   ├── db/
│   │   ├── schema.sql      ← esquema Postgres completo (fuente de verdad)
│   │   ├── seed.ts         ← catálogo de especialidades + datos demo
│   │   └── index.ts        ← conexión PGlite + helpers q()/one()
│   └── matching/
│       ├── pricing.ts      ← bandas de precio protegidas (piso 85% / techo 130%)
│       └── engine.ts       ← motor híbrido: olas geográficas, aceptación
│                             atómica, máquina de estados, auditoría
└── app/
    ├── paciente/           ← UI paciente
    ├── pro/                ← UI profesional
    ├── admin/              ← UI backoffice
    └── api/
        ├── specialties/            GET catálogo + bandas
        ├── requests/               POST crear · GET historial
        ├── requests/[id]/          GET estado vivo · PATCH cancelar
        ├── requests/[id]/bids/     POST ofertar · PATCH aceptar oferta
        ├── requests/[id]/rating/   POST calificación bidireccional
        ├── pro/feed/               GET bandeja del profesional
        ├── pro/actions/            POST aceptar/rechazar/transiciones
        ├── admin/credentials/      GET cola · PATCH aprobar/rechazar
        └── session/                GET sesión demo (→ sustituir por OTP)
```

### Motor de matching híbrido (PRD §2)

- **Urgente (lógica DiDi):** broadcast por olas geográficas 3 → 5 → 8 km cada
  40 s. El primer profesional aprobado que acepta gana (UPDATE condicional
  atómico — dos aceptaciones simultáneas no pueden colisionar).
- **Programado (lógica inDrive protegida):** el paciente propone tarifa dentro
  de la **banda protegida** (mínimo 85% de la recomendada — el "precio piso"
  que evita la guerra de precios), los profesionales aceptan o contraofertan
  dentro de la misma banda, y el paciente elige.
- Las olas avanzan de forma *lazy* con cada polling (sin scheduler). En
  producción: worker (BullMQ / pg_cron) con la misma lógica.

### Reglas clave implementadas

- Un profesional **sólo** entra al matching con `estado_verificacion='aprobado'`,
  y sólo llega a aprobado cuando **todas** sus credenciales pasan el backoffice.
- Consentimiento LOPDP explícito y obligatorio al crear cada solicitud
  (dato de salud = categoría sensible); bitácora `request_events` para
  trazabilidad de cada acción sobre la solicitud.
- Máquina de estados con transiciones validadas:
  `publicada → asignada → en_camino → en_atencion → completada → calificada`
  (+ `cancelada` / `expirada`).
- Comisión de plataforma (18%, `pricing.ts`) registrada al finalizar servicio.

## Pendiente para producción (roadmap corto)

1. **Auth real por OTP SMS** (tabla `otp_codes` ya existe; integrar Twilio o
   similar) y sesiones firmadas; hoy `/api/session` expone perfiles demo.
2. **Postgres gestionado + PostGIS** (`ST_DWithin` en vez de haversine en JS).
3. **Pagos** (Payphone/Kushki/Datafast) con retención de comisión.
4. Subida real de archivos de credenciales y adjuntos clínicos (S3/R2 cifrado).
5. Notificaciones push / WebSocket en vez de polling.
6. Worker para olas y expiraciones (hoy avanzan lazy con el polling).
7. Panel admin con login y roles; rate-limiting y auditoría de acceso a
   datos clínicos por usuario (LOPDP art. 37 — seguridad de datos).
