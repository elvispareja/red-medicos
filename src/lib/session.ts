"use client";

/* Sesión en cliente (MVP). Con Laravel: guardar también el JWT y
   mandarlo como Bearer en cada request (docs/plan-backend-laravel/07). */

export type SessionUser = {
  rol: "paciente" | "profesional" | "admin";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: any;
};

const KEY = "rm_session";

export function getSession(): SessionUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: SessionUser) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

/** Redirige a /login si no hay sesión del rol pedido. Devuelve la sesión o null. */
export function requireRole(rol: SessionUser["rol"]): SessionUser | null {
  const s = getSession();
  if (!s || s.rol !== rol) {
    if (typeof window !== "undefined")
      window.location.assign(`/login?rol=${rol}`);
    return null;
  }
  return s;
}
