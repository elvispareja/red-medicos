# 05 — Autenticación: OTP + JWT + roles

## Flujo

1. `POST /auth/otp/request {telefono, rol}` → genera código de 6 dígitos, guarda en `otp_codes` (expira 5 min), envía por SMS (`OTP_DRIVER=log` en dev lo escribe al log y lo devuelve como `codigo_demo`; `twilio` en prod).
2. `POST /auth/otp/verify {telefono, codigo, rol, nombre?}` →
   - valida código vigente y no consumido (consume al usarlo; máx 5 intentos por código);
   - **paciente**: crea el user si no existe (con `nombre` requerido la primera vez);
   - **profesional**: crea user + professional en estado `pendiente` (onboarding de credenciales después);
   - **admin**: NUNCA se auto-crea — solo usuarios sembrados/promovidos manualmente;
   - emite JWT.
3. Respuesta: `{token, token_type:'bearer', expires_in, user:{id, rol, nombre, telefono, professional_id?}}`.

## Configuración JWT (`php-open-source-saver/jwt-auth`)

- `php artisan jwt:secret`; TTL 30 días (`JWT_TTL=43200`) — app móvil, sesiones largas; `refresh` habilitado, blacklist ON para logout.
- Claims custom en el token: `rol`, `professional_id` (si aplica). Modelo `User` implementa `JWTSubject`:
  ```php
  public function getJWTCustomClaims(): array {
    return ['rol' => $this->rol, 'professional_id' => $this->professional?->id];
  }
  ```
- `config/auth.php`: guard `api` con driver `jwt`, provider `users`.

## Modelo de usuarios y roles

- UNA tabla `users` con columna `rol` (`paciente|profesional|admin`) + `telefono` unique (login es por teléfono, `password` nullable — no se usa).
- El perfil clínico-profesional vive en `professionals` (FK `user_id`). Un user profesional también puede actuar como paciente en su propia cuenta paciente (teléfonos distintos) — NO mezclar roles en un mismo user en el MVP.

## Middleware

```php
Route::prefix('v1')->group(function () {
  // público: auth/*, specialties
  Route::middleware(['auth:api', 'role:paciente'])->group(...);
  Route::middleware(['auth:api', 'role:profesional'])->group(...);
  Route::middleware(['auth:api', 'role:admin'])->group(...);
  // mixto (chat, detalle de solicitud): auth:api + policy de propiedad
});
```

- `RoleMiddleware`: compara claim `rol`; 403 si no coincide.
- **Policies** (`ServiceRequestPolicy`): `view` (dueño, asignado o admin), `cancel` (dueño o admin), `chat` (dueño o asignado, y estado activo), `transition` (profesional asignado).
- Acción de profesional adicionalmente exige `professional.estado_verificacion === 'aprobado'` (en el Service, no solo en middleware) — regla de oro #1.

## Seguridad

- Throttle 5/min en solicitud de OTP por teléfono e IP; códigos de un solo uso; comparación en tiempo constante.
- No exponer teléfonos de terceros en respuestas (el paciente ve nombre + inicial del profesional; teléfonos completos solo para admin). Llamadas enmascaradas quedan para producción (08).
- CORS: permitir el dominio del frontend Next.js.
- Logs: nunca loggear el cuerpo de `motivo`/datos clínicos en logs de aplicación (LOPDP) — solo IDs.
