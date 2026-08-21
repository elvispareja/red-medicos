# Product Requirements Document (PRD)
## MVP: Red de Profesionales de la Salud a Domicilio (B2C)

---

## 1. Visión General del Producto y Tesis
* **Propósito:** Descentralizar la atención médica conectando directamente a pacientes con profesionales de la salud (médicos generales, especialistas, enfermeros, fisioterapeutas) para servicios domiciliarios y de urgencia moderada, optimizando la cobertura geográfica mediante una red geolocalizada.
* **Modelo de Negocio:** Marketplace B2C con un motor de matching híbrido (Asignación algorítmica para urgencias + Contraoferta acotada para servicios programados).
* **Mercado Inicial:** Ecuador (Quito), cumpliendo estrictamente con la normativa de protección de datos (LOPDP) y regulaciones del MSP/ACESS.

---

## 2. Arquitectura de Matching y Reglas de Negocio
Para evitar la "guerra de precios" a la baja que degrada la profesión médica y afecta la calidad, el sistema utiliza un mecanismo de **Bandas de Precios Protegidas** (Inspirado en inDrive pero adaptado a salud).

### A. Servicio Inmediato / Urgencia Moderada (Lógica DiDi)
* **Cuándo aplica:** El paciente necesita atención en menos de 1 o 2 horas (ej. inyección, curación, médico general por malestar agudo).
* **Mecánica:**
  1. El sistema fija un precio fijo por especialidad y distancia.
  2. Broadcast automático por olas geográficas a los profesionales disponibles en un radio cercano (ej. 3 km, luego 5 km).
  3. El primer profesional que acepta se lleva el servicio. Cero negociación.

### B. Servicio Programado / A Domicilio (Lógica inDrive Modificado)
* **Cuándo aplica:** Consultas programadas, terapias, cuidados por horas, exámenes.
* **Mecánica:**
  1. El paciente publica su solicitud especificando fecha, hora, síntomas/motivo y ubicación.
  2. El sistema calcula y muestra una **Tarifa Recomendada** basada en la especialidad.
  3. **Banda de Negociación Protegida:** El paciente propone un valor, pero el sistema aplica un límite inferior estricto (ej. no se permite ofrecer menos del 85% de la tarifa recomendada).
  4. Los profesionales cercanos reciben la solicitud y pueden aceptar la tarifa o enviar una contraoferta dentro de los márgenes permitidos.
  5. El paciente revisa las ofertas (verificando credenciales, calificación y precio) y selecciona al profesional.

---

## 3. Flujo de Usuario Detallado (User Journey — Lado Paciente B2C)

1. **Onboarding y Registro:** Ingreso rápido mediante número de teléfono (OTP por SMS) o correo electrónico.
2. **Home Principal:** 
   * Mapa interactivo en tiempo real con profesionales disponibles cercanos (modo radar anónimo).
   * Verticales/Especialidades en tarjetas: *Médico General, Enfermería, Fisioterapia, Pediatría, Toma de Muestras*.
3. **Formulario de Solicitud (Wizard Vertical):**
   * **¿Dónde?:** Dirección de domicilio (geolocalización automática + autocompletado con Google Places) y referencia.
   * **¿Para quién?:** Switch "Soy el paciente" o "Para un familiar".
   * **¿Cuándo?:** Opciones rápidas (Ahora / En menos de 1 hora) o Programar (Fecha y hora específica).
   * **Motivo de consulta:** Campo de texto libre + chips de requisitos opcionales (ej. *Requiere inyectología, paciente adulto mayor, post-quirúrgico*).
   * **Adjuntos:** Subida opcional de fotos (recetas previas, fotos de lesiones) con advertencia clara sobre privacidad bajo la LOPDP.
   * **Tarifa:** Visualización de la tarifa recomendada y campo de oferta controlada.
4. **Pantalla de Espera (Búsqueda / Subasta):**
   * Ilustración de estado: *"Buscando profesionales en tu zona. Esto puede demorar unos minutos..."*.
   * Indicador dinámico de prueba social: *"2 profesionales están revisando tu solicitud"*.
   * Opción de cancelar de forma segura antes de la asignación.
5. **Servicio en Curso:**
   * Visualización del profesional asignado (Foto real, nombre, especialidad, número de registro SENESCYT verificado, calificación en estrellas).
   * Seguimiento en mapa del trayecto del médico.
   * Canal de comunicación seguro (Chat interno o llamada enmascarada).
6. **Cierre y Calificación:**
   * Visualización de indicaciones de post-atención o resumen digital.
   * Calificación bidireccional (Estrellas + comentarios opcionales).

---

## 4. Arquitectura de Datos Básica (Entidades Principales)

* **User (Paciente):** `id`, `nombre`, `telefono`, `email`, `ubicacion_frecuente`, `created_at`.
* **Professional (Médico/Personal):** `id`, `nombre`, `especialidad_id`, `documento_identidad`, `registro_senescyt`, `estado_verificacion` (pendiente, aprobado, rechazado), `calificacion_promedio`, `ubicacion_actual`.
* **ServiceRequest (Solicitud):** `id`, `paciente_id`, `especialidad_id`, `tipo_servicio` (urgente/programado), `lat`, `lng`, `direccion`, `motivo`, `tarifa_sugerida`, `tarifa_ofertada`, `estado`.
* **Bid (Oferta/Contraoferta):** `id`, `solicitud_id`, `professional_id`, `monto_propuesto`, `estado` (enviada, aceptada, rechazada).
* **CredentialVerification (Backoffice):** `id`, `professional_id`, `tipo_documento`, `url_archivo`, `status_validacion`.

---

## 5. Máquina de Estados de la Solicitud

```text
[BORRADOR] 
    ↓ (Paciente confirma datos)
[PUBLICADA / BUSCANDO] 
    ├─► (Si expira sin cobertura) ──► [EXPIRADA / SIN_COBERTURA]
    ├─► (Paciente cancela) ────────► [CANCELADA]
    ↓ (Profesional acepta o paciente selecciona oferta)
[ASIGNADA] 
    ↓ (Profesional inicia recorrido)
[EN_CAMINO] 
    ↓ (Profesional llega al domicilio)
[EN_ATENCIÓN] 
    ↓ (Finaliza el servicio médico)
[COMPLETADA] 
    ↓ (Calificación mutua)
[CALIFICADA]