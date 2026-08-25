# 06 — Plan de fases (ejecutable)

Cada fase termina con sus **criterios de aceptación en verde** (tests Pest + verificación manual) antes de pasar a la siguiente. Commits por fase.

---

## Fase 0 — Bootstrap (½ día)
- `laravel new red-medicos-api --api`, PHP 8.3, Postgres 16 en `docker-compose.yml` (servicio `db` + `redis`).
- Instalar `php-open-source-saver/jwt-auth`, Pest, Pint. Configurar TZ/locale/env (ver 01).
- CI mínimo: `pint --test` + `pest` en GitHub Actions.

**Acepta:** `php artisan test` corre en verde en CI con Postgres de servicio.

## Fase 1 — Esquema + seeds (1 día)
- Las 12 migraciones de `02-esquema-datos.md` + modelos con casts/relaciones + Enums.
- `DemoSeeder` con los datos del MVP.

**Acepta:** `migrate:fresh --seed` en verde; test de que la banda de cada especialidad seed calcula igual que `pricing.ts` (tabla de casos: medico_general urgente ⇒ rec 39.50, piso 33.58, techo 51.35 — generar los valores esperados ejecutando los datos del seed contra las fórmulas de 03).

## Fase 2 — Auth OTP + JWT (1-2 días)
- `OtpService` (driver log), controladores auth, RoleMiddleware, claims custom, policies base.

**Acepta (tests):** request+verify crea paciente y devuelve token usable; rol equivocado ⇒ 403; token expirado ⇒ 401; OTP consumido no se reutiliza; throttle activo; admin no se auto-crea.

## Fase 3 — Solicitudes + pricing (2 días)
- `PriceBand`, POST/GET `/requests`, GET/PATCH `/requests/{id}`, validación de consentimiento LOPDP, generación de código RM-XXXX, `AuditLog`.

**Acepta:** crear solicitud fuera de banda ⇒ 422 con mensaje exacto de 03; sin consentimiento ⇒ 422; detalle solo visible para dueño/admin (403 a terceros); evento `publicada` registrado.

## Fase 4 — Motor de matching (2-3 días) ⚠️ la fase crítica
- `WaveEngine` (broadcastWave idéntico a engine.ts), `AdvanceWavesJob` + scheduler cada 15 s, `Assignment::acceptUrgent/acceptBid`, `StateMachine`, endpoints `/pro/feed`, `/pro/actions`, `/requests/{id}/bids`.

**Acepta (tests):**
- Urgente notifica solo aprobados+disponibles ≤3 km en ola 1; a los 40 s amplía a 5 km; a los 30 min expira.
- **Carrera**: dos aceptaciones simultáneas ⇒ exactamente una gana, la otra recibe 409 (test con dos requests concurrentes o aserción de filas afectadas).
- Profesional `pendiente`/`suspendido` no aparece en feed ni puede aceptar (403).
- Contraoferta fuera de banda ⇒ 422. Paciente acepta bid ⇒ tarifa_final = monto del bid, resto rechazadas.
- Transición inválida (`publicada→completada`) ⇒ 409.

## Fase 5 — Chat + pagos + calificaciones (1-2 días)
- Messages (GET/POST con policy + estado activo), Payments (driver fake), Ratings con actualización de promedio, `/pro/earnings`.

**Acepta:** chat en `completada` ⇒ 409; pagar sin completar ⇒ 409; doble pago ⇒ 409; comisión de $37.19 = $6.69 y neto $30.50; calificar actualiza promedio incremental y transiciona a `calificada`.

## Fase 6 — Credenciales + documentos (1 día)
- `/pro/credentials`, `POST /credentials/{id}/file` (multipart → Storage, valida mime/2 MB), `/admin/credentials` GET/PATCH con recálculo de estado del profesional.

**Acepta:** aprobar sin `archivo_url` ⇒ 403; subir doc nuevo resetea a pendiente; todas aprobadas ⇒ profesional `aprobado` y aparece en matching; una rechazada ⇒ `rechazado`.

## Fase 7 — Backoffice (1-2 días)
- `/admin/stats`, `/admin/requests` (filtros + cancelar), `/admin/professionals` (suspender/reactivar), `/admin/finance` (resumen, pagos, liquidaciones).

**Acepta:** cancelación admin registra `cancelada_admin` con motivo; suspender saca del feed inmediatamente; cifras de finance cuadran con payments seed (gmv = Σ monto, comision = Σ comision, tarjeta+efectivo = gmv); acceso admin a datos clínicos deja evento `acceso_admin`.

## Fase 8 — Integración frontend + cierre (1-2 días)
- Seguir `07-integracion-frontend.md`: cliente API en Next.js, login OTP, reemplazo de fetches, CORS.
- Smoke E2E manual del flujo completo con 3 navegadores (paciente/pro/admin).
- Revisión final contra el checklist de `08-despliegue-produccion.md` (lo que sea de código: storage S3-ready, drivers de pago/SMS intercambiables, config por env).

**Acepta:** flujo completo demo: registro paciente → solicitud urgente → pro acepta → estados → chat → pago tarjeta (fake) → calificación → visible en backoffice y en earnings. Sin ningún fetch al backend viejo.

---

**Estimación total: 10-14 días de agente.** Prioridad si hay que recortar: Fases 0-5 son el producto; 6-7 lo hacen operable; 8 lo conecta.
