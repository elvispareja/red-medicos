# 04 — Contrato API REST v1

Base: `/api/v1`. JSON. Errores: `{ "error": "mensaje legible en español" }` con status apropiado (400 validación, 401 sin token, 403 rol/propiedad, 404, 409 conflicto de estado, 413 archivo grande, 422 FormRequest). Autenticación: `Authorization: Bearer <jwt>` salvo donde se indique **público**.

La forma de cada respuesta replica la API del MVP (`src/app/api/**`) — el frontend existente debe funcionar cambiando solo base URL y auth.

## Auth (público) — detalle en 05
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| POST | `/auth/otp/request` | `{telefono, rol}` | `{ok, expira_en}` (dev: incluye `codigo_demo`) |
| POST | `/auth/otp/verify` | `{telefono, codigo, rol, nombre?}` | `{token, token_type, expires_in, user}` |
| POST | `/auth/refresh` | — (Bearer) | `{token, ...}` |
| GET | `/auth/me` | — | perfil según rol |
| POST | `/auth/logout` | — | `{ok}` (invalida token) |

## Catálogo (público)
| GET | `/specialties` | Lista con tarifas y banda calculable |

## Paciente (rol: paciente)
| Método | Ruta | Notas |
|---|---|---|
| POST | `/requests` | Crear solicitud. Body: specialty_id, tipo_servicio, lat/lng/direccion/referencia, motivo, requisitos[], para_terceros + datos tercero, tarifa_ofertada, consentimiento_lopdp (**obligatorio true**), programado_para (si programado). Valida banda. Urgente ⇒ inicia ola 1. Devuelve solicitud con codigo. |
| GET | `/requests?patient_id=me` | Historial propio |
| GET | `/requests/{id}` | Detalle + social (nº revisando), bids, profesional asignado (con ubicación si activo), pago. Solo dueño/asignado/admin. |
| PATCH | `/requests/{id}` | `{accion:'cancelar', motivo?}` |
| PATCH | `/requests/{id}/bids` | `{bid_id, accion:'aceptar'}` — acepta oferta (atómico) |
| POST | `/requests/{id}/rating` | `{estrellas, comentario?}` |
| GET/POST | `/requests/{id}/messages` | Chat; POST `{texto}` (autor se infiere del JWT). 409 si el servicio no está activo. |
| POST | `/requests/{id}/payment` | `{metodo:'tarjeta'|'efectivo'}` → registra pago con comisión 18% |

## Profesional (rol: profesional, `aprobado` para actuar)
| Método | Ruta | Notas |
|---|---|---|
| GET | `/pro/feed` | `{urgentes[] (broadcast propios pendientes con distancia), programadas[] (de su especialidad con banda), activa (servicio en curso), ganancias_resumen}` |
| POST | `/pro/actions` | `{accion:'aceptar_urgente', request_id}` · `{accion:'estado', request_id, a:'en_camino'|'en_atencion'|'completada'}` · `{accion:'disponibilidad', disponible}` · `{accion:'ubicacion', lat, lng}` · `{accion:'rechazar_urgente', request_id}` |
| POST | `/requests/{id}/bids` | `{monto_propuesto, mensaje?, eta_minutos?}` — contraoferta dentro de banda; o `{aceptar_tarifa:true}` |
| GET | `/pro/earnings` | `{servicios, bruto, comision, neto, movimientos[]}` |
| GET/POST | `/requests/{id}/messages` | Chat (solo asignado) |
| POST | `/pro/credentials` | Alta de credencial propia `{tipo_documento, numero_documento}` |
| POST | `/credentials/{id}/file` | Subir imagen documento legal: multipart `file` (png/jpg/webp ≤2 MB) → guarda en storage, setea archivo_url, status→pendiente |

## Admin (rol: admin)
| Método | Ruta | Notas |
|---|---|---|
| GET | `/admin/stats` | KPIs + demanda por especialidad + últimos 12 eventos |
| GET | `/admin/requests?estado=activas\|completadas\|cancelada\|expirada` | Listado operativo (máx 100) |
| PATCH | `/admin/requests` | `{accion:'cancelar', request_id, motivo}` |
| GET | `/admin/professionals` | Listado con métricas (rating, servicios, neto, comisión) |
| PATCH | `/admin/professionals` | `{professional_id, accion:'suspender'|'reactivar'}` |
| GET | `/admin/credentials` | Cola agrupada por profesional (incluye archivo_url) |
| PATCH | `/admin/credentials` | `{credential_id, decision:'aprobado'|'rechazado', nota?}` — **403 si aprueba sin archivo_url**; recalcula estado del profesional |
| GET | `/admin/finance` | `{resumen{gmv,comision,neto,tarjeta,efectivo,pagos}, pagos[], liquidaciones[]}` |

## Reglas transversales

- **Propiedad**: paciente solo ve/muta sus solicitudes; profesional solo las asignadas a él o las de su feed; 403 en caso contrario. `patient_id`/`professional_id` SIEMPRE salen del JWT, nunca del body.
- **Idempotencia práctica**: aceptar algo ya tomado ⇒ 409 con mensaje del motor; pagar dos veces ⇒ 409.
- Paginación simple `?limit=&offset=` donde aplique (listados admin).
- Rate limit: `throttle:60,1` general; `throttle:5,1` en `/auth/otp/request`.
