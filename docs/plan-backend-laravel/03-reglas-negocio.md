# 03 — Reglas de negocio (el corazón de la plataforma)

Referencia ejecutable: `src/lib/matching/engine.ts` y `pricing.ts`. Los resultados en Laravel deben ser idénticos.

## 3.1 Banda de precios protegida (`Services/Pricing/PriceBand.php`)

```
recomendada = tarifa_base × (recargo_urgencia si tipo=urgente, si no ×1)   // redondeo 2 dec
piso        = max(recomendada × 0.85, tarifa_minima)
techo       = recomendada × 1.30
```

- La oferta del paciente y toda contraoferta de profesional se validan contra la banda **en servidor**. Mensajes de error legibles (ver pricing.ts).
- `splitComision(tarifa_final)`: comision = round(tarifa_final × 0.18, 2); neto = tarifa_final − comision.

## 3.2 Matching híbrido

### Urgente → broadcast por olas (lógica DiDi)
- Radios: **3 km → 5 km → 8 km**; una ola nueva cada **40 s**; TTL de la solicitud: **30 min** (luego `expirada`, motivo "Sin cobertura disponible en la zona").
- Candidatos por ola: profesionales de la especialidad, `estado_verificacion='aprobado'`, `disponible=true`, con lat/lng, no notificados antes (unique en broadcast_targets), a distancia ≤ radio (haversine).
- Cada ola inserta en `broadcast_targets` (con distancia_km) y registra evento `ola_avanzada`.
- **Aceptación atómica** (`Assignment::acceptUrgent`):
  ```sql
  UPDATE service_requests
     SET estado='asignada', professional_id=:pro, asignada_at=now(), tarifa_final=tarifa_ofertada
   WHERE id=:id AND estado='publicada' AND professional_id IS NULL
  ```
  0 filas afectadas ⇒ "La solicitud ya fue tomada por otro profesional." Después: marcar target aceptado, resto `vencido`, log `asignada`.
- En Laravel las olas avanzan con `AdvanceWavesJob` (cada 15 s revisa solicitudes `publicada` urgentes cuya última ola tenga >40 s y las que hayan expirado).

### Programado → ofertas (lógica inDrive)
- Visible para TODOS los profesionales aprobados de la especialidad (sin radio), TTL 24 h.
- El profesional puede **aceptar la tarifa** del paciente (equivale a bid por el mismo monto que el paciente auto-acepta… en el MVP: crea bid y asigna directo — replicar comportamiento de `/api/pro/actions`) o **contraofertar** dentro de la banda (bid con mensaje y eta).
- El paciente elige una oferta → `Assignment::acceptBid` (mismo UPDATE atómico, `tarifa_final = monto_propuesto`; bid elegida `aceptada`, resto `rechazada`).

## 3.3 Máquina de estados

```
publicada  → asignada | cancelada | expirada
asignada   → en_camino | cancelada
en_camino  → en_atencion | cancelada
en_atencion→ completada
completada → calificada
```

- `StateMachine::transition($request, $from, $to, $actor)` — UPDATE condicional `WHERE estado=:from`; 0 filas ⇒ error "Estado cambió, recarga". `completada` setea `completada_at` y calcula `comision_plataforma` con splitComision.
- Quién puede qué: profesional asignado mueve asignada→en_camino→en_atencion→completada; paciente cancela (hasta en_camino) y elige ofertas; admin cancela cualquier estado activo (motivo_cierre = "Cancelada por soporte: ...").

## 3.4 Verificación de credenciales

- Un profesional pasa a `aprobado` **solo cuando TODAS sus credenciales están aprobadas**; si alguna se rechaza → `rechazado`; mezcla → `en_revision`. Recalcular en cada PATCH (ver `api/admin/credentials/route.ts`).
- **Aprobar exige `archivo_url` presente** (imagen del documento legal). Subir/reemplazar documento devuelve la credencial a `pendiente` y limpia nota/revisor.
- `suspendido`: fuera del matching y `disponible=false`. Reactivar re-valida credenciales (todas aprobadas ⇒ aprobado, si no en_revision).

## 3.5 Chat del servicio

- Solo entre paciente y profesional de la solicitud, **solo en estados asignada/en_camino/en_atencion** (409 si no). Máx 500 chars/mensaje. Al finalizar el servicio el canal queda cerrado (histórico legible, sin escritura).

## 3.6 Pagos

- Solo con solicitud `completada|calificada`, `tarifa_final` no nula y sin pago previo (unique request_id ⇒ 409 "ya está pagado").
- `tarjeta` → driver de pago (fase 1-7: fake que aprueba; prod: Payphone/Kushki, ver 08). `efectivo` → solo registra.
- Registrar siempre: monto, comision (18%), neto_profesional, proveedor. Evento `pago_registrado`.

## 3.7 Calificaciones

- Bidireccional, 1-5 estrellas, unique (request_id, autor_tipo). La del paciente actualiza el promedio del profesional (media incremental + total_calificaciones, total_servicios). Al calificar con solicitud `completada` → transición a `calificada`.

## 3.8 Auditoría LOPDP

- `AuditLog::log($requestId, $tipo, $actorTipo, $actorId, $detalle)` en: publicada, ola_avanzada, asignada, oferta_enviada, oferta_aceptada, en_camino, en_atencion, completada, calificada, cancelada, cancelada_admin, expirada, pago_registrado, y **lectura de datos clínicos por admin** (`acceso_admin`).
