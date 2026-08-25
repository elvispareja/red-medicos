# 07 — Integración del frontend Next.js

El frontend actual (este repo) ya implementa todas las pantallas. La integración consiste en apuntar sus fetches a Laravel y añadir el login OTP real.

## Pasos

1. **Cliente API** — crear `src/lib/api.ts`:
   ```ts
   const BASE = process.env.NEXT_PUBLIC_API_URL; // p.ej. http://localhost:8000/api/v1
   export async function api(path: string, init?: RequestInit) {
     const token = localStorage.getItem("rm_token");
     const res = await fetch(`${BASE}${path}`, {
       ...init,
       headers: {
         "Content-Type": "application/json",
         ...(token ? { Authorization: `Bearer ${token}` } : {}),
         ...init?.headers,
       },
     });
     if (res.status === 401) { localStorage.removeItem("rm_token"); location.assign("/login"); }
     return res;
   }
   ```
2. **Login OTP** — página `/login` (rol seleccionable): teléfono → código → guarda `rm_token` + `rm_user`. En dev muestra el `codigo_demo` que devuelve la API.
3. **Reemplazo de fetches** — buscar todos los `fetch("/api/...")` en `src/app/{paciente,pro,admin}/page.tsx` y componentes, cambiarlos por `api("/...")` con las rutas de `04-contrato-api.md`. Quitar `patient_id`/`professional_id` de los bodies: ahora salen del JWT.
4. **Subida de documentos** — el admin/pro envía `FormData` con `file` a `/credentials/{id}/file` (ya no JSON base64).
5. **Borrar el backend demo** — eliminar `src/app/api/**`, `src/lib/db/**`, `src/lib/matching/**` y la dependencia `@electric-sql/pglite` una vez que todo apunte a Laravel.
6. **CORS** — en Laravel permitir el origin del front (`config/cors.php`).

## Mapa de pantallas → endpoints

| Pantalla | Endpoints |
|---|---|
| `/login` | `/auth/otp/request`, `/auth/otp/verify` |
| `/paciente` home + wizard | `/specialties`, POST `/requests` |
| `/paciente` espera/ofertas | GET `/requests/{id}` (poll 3 s), PATCH `/requests/{id}/bids`, PATCH cancelar |
| `/paciente` seguimiento | GET `/requests/{id}` (poll), `/requests/{id}/messages` |
| `/paciente` pago + rating | POST `/requests/{id}/payment`, POST `/requests/{id}/rating` |
| `/pro` bandeja | GET `/pro/feed` (poll 5 s), POST `/pro/actions`, POST `/requests/{id}/bids` |
| `/pro` servicio activo | POST `/pro/actions` (estados), `/requests/{id}/messages` |
| `/pro` ganancias | GET `/pro/earnings` |
| `/admin` (5 tabs) | `/admin/stats`, `/admin/requests`, `/admin/professionals`, `/admin/credentials`, `/admin/finance`, POST `/credentials/{id}/file` |

## Polling

Mantener los intervalos actuales (3 s chat/estado paciente, 5-8 s feeds). Post-fase 8 opcional: Laravel Reverb + Echo para tiempo real.
