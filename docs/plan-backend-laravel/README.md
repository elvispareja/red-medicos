# Plan de desarrollo — Backend Laravel + PostgreSQL + JWT

**Audiencia: agente de desarrollo (Claude Code).** Esta carpeta es el plan completo para llevar Red Médicos de MVP demo (Next.js API routes + PGlite) a plataforma 100% desarrollada con backend **Laravel 11 + PostgreSQL 16** y autenticación **JWT**.

## Orden de lectura

| # | Documento | Contenido |
|---|---|---|
| 1 | `01-arquitectura.md` | Stack, estructura del proyecto, decisiones técnicas |
| 2 | `03-reglas-negocio.md` | Matching por olas, bandas de precio, máquina de estados, comisión — **léelo antes que el esquema** |
| 3 | `02-esquema-datos.md` | Tablas → migraciones Eloquent |
| 4 | `05-auth-jwt.md` | OTP + JWT, roles y guards |
| 5 | `04-contrato-api.md` | Contrato REST v1 completo |
| 6 | `06-plan-de-fases.md` | **El plan ejecutable**: 8 fases con criterios de aceptación |
| 7 | `07-integracion-frontend.md` | Cómo el Next.js existente pasa a consumir la API Laravel |
| 8 | `08-despliegue-produccion.md` | Infra, storage, pagos reales, SMS, checklist LOPDP |

## Código de referencia (especificación ejecutable)

El repo actual (`src/`) ES la especificación de comportamiento. No portes línea a línea; reproduce resultados idénticos:

- `src/lib/db/schema.sql` — fuente de verdad del modelo de datos (13 tablas)
- `src/lib/matching/engine.ts` — olas, aceptación atómica, transiciones
- `src/lib/matching/pricing.ts` — banda de precios y comisión
- `src/app/api/**` — comportamiento actual de cada endpoint (a replicar en Laravel)
- `docs/PRD-MVP.md` — contexto de producto

## Reglas de oro (no negociables)

1. Solo profesionales `aprobado` entran al matching / ofertan / aceptan — validado en servidor en CADA acción.
2. Asignación **atómica**: `UPDATE ... WHERE estado='publicada' AND professional_id IS NULL` — nunca leer-luego-escribir.
3. Banda de precios: piso = max(85% recomendada, tarifa_minima); techo = 130%. Validada en servidor.
4. Comisión = **18%** de `tarifa_final`, calculada en servidor.
5. LOPDP: datos clínicos = categoría sensible; todo acceso auditado en `request_events`; chat se cierra al finalizar; consentimiento con timestamp.
6. Dinero = `decimal(10,2)`; nunca float. TZ negocio: `America/Guayaquil`. Moneda: USD.
7. Aprobar una credencial exige documento adjunto (`archivo_url` no nulo).

## Definición de "100% desarrollada"

Al terminar la fase 8: registro/login OTP+JWT para los 3 roles, flujo paciente completo (solicitud → matching → seguimiento → chat → pago → calificación), flujo profesional completo (feed, ofertas, servicio, ganancias), backoffice completo (dashboard, operaciones, profesionales, credenciales con documentos, finanzas), tests de negocio en verde, frontend Next.js consumiendo la API Laravel, y checklist de despliegue cumplido.
