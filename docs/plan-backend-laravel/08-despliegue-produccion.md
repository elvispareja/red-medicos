# 08 — Despliegue y producción

## Infraestructura

- **API**: Laravel Forge/Vapor, Fly.io o Railway. PHP 8.3, `php artisan config:cache route:cache`.
- **DB**: Postgres gestionado (Neon/Supabase/RDS) con backups diarios y PITR. `sslmode=require`.
- **Colas**: Redis + Horizon (worker dedicado); scheduler (`schedule:work` o cron cada minuto) para `AdvanceWavesJob`.
- **Frontend**: Vercel con `NEXT_PUBLIC_API_URL` al dominio de la API.
- **Storage documentos**: S3 o Supabase Storage, bucket **privado**; servir con URLs firmadas de 10 min (los documentos legales jamás públicos).

## Integraciones reales (drivers ya previstos por env)

| Servicio | Dev | Prod |
|---|---|---|
| SMS OTP | `OTP_DRIVER=log` | Twilio / Vonage (número EC) |
| Pagos | `PAYMENTS_DRIVER=fake` | **Payphone** o **Kushki** (Ecuador): intención de pago al completar, webhook de confirmación → crea `payments`; reembolsos vía panel |
| Mapas | — (el front usa Leaflet/OSM) | Google Maps API para geocoding/ETA si se requiere precisión |
| Llamadas enmascaradas | no | Twilio Proxy (post-lanzamiento) |

Webhook de pagos: `POST /webhooks/payphone` (público, firma verificada), idempotente por transaction_id.

## Checklist LOPDP (Ecuador) antes de lanzar

- [ ] Consentimiento explícito con timestamp (ya en esquema) + texto legal revisado por abogado.
- [ ] Política de privacidad y términos publicados; DPO designado.
- [ ] Datos clínicos cifrados en reposo (Postgres TDE del proveedor + disco cifrado) y TLS en tránsito.
- [ ] `request_events` inmutable (sin UPDATE/DELETE; revocar permisos a nivel de rol de DB si es posible).
- [ ] Retención definida: datos clínicos y chat purgables a solicitud del titular (endpoint interno de anonimización).
- [ ] Logs de aplicación sin contenido clínico (solo IDs).
- [ ] Acceso admin auditado (`acceso_admin`).

## Checklist técnico de salida

- [ ] `APP_DEBUG=false`, `APP_ENV=production`, JWT_SECRET rotado.
- [ ] Rate limits activos (login 5/min, API 60/min).
- [ ] Sentry (o similar) para errores API + front.
- [ ] Health check `/up` + monitoreo del scheduler (una solicitud urgente sin olas >2 min = alerta).
- [ ] Test de carga básico del endpoint de aceptación (la carrera atómica bajo concurrencia).
- [ ] Seeds de producción: especialidades reales con tarifario aprobado por negocio; usuario admin creado por seeder con teléfono real.
- [ ] Dominio + SSL, CORS restringido al dominio del front.

## Post-lanzamiento (backlog, no bloquea el 100%)

Websockets (Reverb) en vez de polling · notificaciones push (FCM) · llamadas enmascaradas · botón SOS + compartir servicio con familiar · nota clínica de cierre firmada · verificación selfie-vs-cédula al aceptar · precio por distancia (`tarifa_km` ya existe en el esquema) · paquetes de sesiones (fisio) · perfiles de dependientes.
