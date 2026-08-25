# 01 — Arquitectura

## Stack

- **PHP 8.3 · Laravel 11** (API-only: `laravel new red-medicos-api --api`)
- **PostgreSQL 16** (dev vía Docker; prod gestionado: Neon / Supabase / RDS)
- **JWT**: paquete `php-open-source-saver/jwt-auth` (fork mantenido de tymon/jwt-auth)
- **Redis** (colas + cache; en dev puede usarse `QUEUE_CONNECTION=database`)
- **Laravel Horizon** para colas en prod (olas de matching, notificaciones)
- **Pest** para tests
- Storage de documentos: driver `local` en dev, S3/Supabase Storage en prod (`FILESYSTEM_DISK`)

## Estructura del proyecto

```
red-medicos-api/
├── app/
│   ├── Enums/            # RequestStatus, ServiceType, PaymentMethod, VerificationStatus, ActorType
│   ├── Models/           # User, Professional, Specialty, ServiceRequest, Bid, BroadcastTarget,
│   │                     # CredentialVerification, Rating, RequestEvent, Message, Payment, OtpCode
│   ├── Services/
│   │   ├── Matching/
│   │   │   ├── WaveEngine.php        # startBroadcast, advanceWaves, broadcastWave
│   │   │   ├── Assignment.php        # acceptUrgent, acceptBid (atómicos)
│   │   │   └── StateMachine.php      # transition() con tabla TRANSITIONS
│   │   ├── Pricing/PriceBand.php     # computeBand, validateOffer, splitComision
│   │   ├── AuditLog.php              # logEvent → request_events
│   │   └── Otp/OtpService.php        # issue, verify (SMS driver: log en dev, Twilio en prod)
│   ├── Http/
│   │   ├── Controllers/Api/V1/       # Auth, Requests, Bids, Messages, Payments, ProFeed,
│   │   │                             # ProActions, Earnings, Admin{Stats,Requests,Professionals,
│   │   │                             #   Credentials,Finance}, Specialties
│   │   ├── Requests/                 # FormRequest con validación por endpoint
│   │   ├── Resources/                # JsonResource — misma forma JSON que la API actual
│   │   └── Middleware/RoleMiddleware.php
│   └── Jobs/AdvanceWavesJob.php      # reemplaza el avance "lazy" del MVP
├── database/
│   ├── migrations/                   # ver 02-esquema-datos.md
│   └── seeders/DemoSeeder.php        # mismos datos demo del MVP (src/lib/db/seed)
├── routes/api.php                    # prefijo /api/v1
└── tests/Feature/                    # ver criterios de cada fase
```

## Decisiones técnicas

1. **API versionada** `/api/v1/...`. El contrato replica la forma JSON del MVP (ver 04) para que el frontend cambie solo la base URL y el header Authorization.
2. **UUIDs** como PK (`HasUuids`), igual que el MVP.
3. **Lógica de negocio en Services**, no en controladores. Controladores: validar (FormRequest) → llamar service → Resource.
4. **Olas por job programado**: `AdvanceWavesJob` cada 15 s vía `Schedule` + cola (en el MVP era lazy por polling; en Laravel se hace bien desde el inicio). La lógica interna es idéntica a `engine.ts`.
5. **Atomicidad**: las asignaciones usan `DB::update` condicional (una sola sentencia SQL); nada de transacciones leer-luego-escribir para decidir el ganador.
6. **Realtime**: fase 1-7 con polling (como el frontend actual). Websockets (Reverb) queda como mejora post-fase 8, no bloquea el 100%.
7. **Postgres puro**: distancias con fórmula haversine en SQL o en PHP (idéntica a `distanceKm` de engine.ts). PostGIS es mejora opcional de prod.
8. **Config**: `APP_TIMEZONE=America/Guayaquil`, locale `es`, todas las cifras monetarias `decimal:2` en casts.

## Variables de entorno clave

```
DB_CONNECTION=pgsql
JWT_SECRET=            # php artisan jwt:secret
JWT_TTL=43200          # 30 días (móvil); refresh deshabilitado en MVP, ver 05
OTP_DRIVER=log         # log | twilio
PAYMENTS_DRIVER=fake   # fake | payphone
FILESYSTEM_DISK=local  # local | s3
COMISION_PLATAFORMA=0.18
WAVE_RADII_KM=3,5,8
WAVE_SECONDS=40
URGENT_TTL_MIN=30
SCHEDULED_TTL_HOURS=24
```
