"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { saveSession } from "@/lib/session";

const ROLES = [
  { id: "paciente", icon: "🧍", label: "Paciente", dest: "/paciente", demoTel: "0990000001" },
  { id: "profesional", icon: "🧑‍⚕️", label: "Profesional", dest: "/pro", demoTel: "0991000001" },
  { id: "admin", icon: "🖥", label: "Backoffice", dest: "/admin", demoTel: "0992000000" },
] as const;

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}

function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const [rol, setRol] = useState<string>(params.get("rol") ?? "paciente");
  const [paso, setPaso] = useState<"telefono" | "codigo" | "nombre">("telefono");
  const [telefono, setTelefono] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [codigoDemo, setCodigoDemo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const destino = ROLES.find((r) => r.id === rol)!.dest;

  /* Acceso demo (MVP): salta OTP encadenando solicitar+verificar con el teléfono sembrado. */
  async function entrarDemo() {
    setBusy(true); setError(null);
    const tel = ROLES.find((r) => r.id === rol)!.demoTel;
    const r1 = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "solicitar", rol, telefono: tel }),
    });
    const d1 = await r1.json();
    if (!r1.ok) { setBusy(false); setError(d1.error); return; }
    const r2 = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "verificar", rol, telefono: tel, codigo: d1.codigo_demo, nombre: "Gabriel Paciente" }),
    });
    const d2 = await r2.json();
    setBusy(false);
    if (!r2.ok) { setError(d2.error); return; }
    saveSession({ rol: d2.rol, user: d2.user });
    router.push(destino);
  }

  async function solicitar() {
    setBusy(true); setError(null);
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "solicitar", rol, telefono }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setError(data.error); return; }
    setCodigoDemo(data.codigo_demo ?? null);
    setPaso("codigo");
  }

  async function verificar() {
    setBusy(true); setError(null);
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "verificar", rol, telefono, codigo, nombre }),
    });
    const data = await res.json();
    setBusy(false);
    if (res.status === 422 && data.error === "nombre_requerido") { setPaso("nombre"); return; }
    if (!res.ok) { setError(data.error); return; }
    saveSession({ rol: data.rol, user: data.user });
    router.push(destino);
  }

  return (
    <main className="mx-auto max-w-md min-h-screen flex flex-col justify-center px-6 py-10 gap-8">
      <header className="text-center space-y-3">
        <Link href="/" className="inline-block">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-brand text-white grid place-items-center font-display text-2xl font-extrabold">+</div>
        </Link>
        <h1 className="text-2xl font-bold">Ingresar a Red Médicos</h1>
        <p className="text-sm text-inkmuted">Te enviamos un código por SMS para verificar tu número.</p>
      </header>

      <div className="flex gap-1.5 rounded-2xl bg-sandline/50 p-1.5">
        {ROLES.map((r) => (
          <button
            key={r.id}
            onClick={() => { setRol(r.id); setPaso("telefono"); setError(null); }}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${rol === r.id ? "bg-white shadow-sm" : "text-inkmuted"}`}
          >
            {r.icon} {r.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-sandline bg-white shadow-[0_1px_2px_rgba(28,43,42,0.05)] p-6 space-y-4">
        {paso === "telefono" && (
          <>
            <label className="block text-sm font-semibold">Número de celular</label>
            <input
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") solicitar(); }}
              placeholder="09XXXXXXXX"
              inputMode="tel"
              autoFocus
              className="w-full rounded-xl border border-sandline bg-sand/50 px-4 py-3.5 text-lg tracking-wide outline-none focus:border-brand"
            />
            <button
              onClick={solicitar}
              disabled={busy || telefono.trim().length < 10}
              className="w-full rounded-2xl bg-brand text-white py-3.5 font-semibold disabled:opacity-40"
            >
              {busy ? "Enviando…" : "Enviar código"}
            </button>
            <button
              onClick={entrarDemo}
              disabled={busy}
              className="w-full rounded-2xl border border-brand text-brand py-3 font-semibold disabled:opacity-40"
            >
              {busy ? "Entrando…" : "Entrar sin código (demo)"}
            </button>
          </>
        )}

        {paso === "codigo" && (
          <>
            <label className="block text-sm font-semibold">Código de 6 dígitos</label>
            <p className="text-xs text-inkmuted -mt-2">Enviado al {telefono}</p>
            {codigoDemo && (
              <p className="rounded-xl bg-brand-tint text-brand-dark text-center text-sm font-bold py-2.5 tracking-[0.3em]">
                {codigoDemo}
                <span className="block text-[10px] font-medium tracking-normal opacity-70">demo: sin SMS aún — usa este código</span>
              </p>
            )}
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
              onKeyDown={(e) => { if (e.key === "Enter") verificar(); }}
              placeholder="······"
              inputMode="numeric"
              autoFocus
              className="w-full rounded-xl border border-sandline bg-sand/50 px-4 py-3.5 text-2xl text-center tracking-[0.4em] outline-none focus:border-brand"
            />
            <button
              onClick={verificar}
              disabled={busy || codigo.length !== 6}
              className="w-full rounded-2xl bg-brand text-white py-3.5 font-semibold disabled:opacity-40"
            >
              {busy ? "Verificando…" : "Verificar e ingresar"}
            </button>
            <button onClick={() => setPaso("telefono")} className="w-full text-xs text-inkmuted hover:text-ink">
              Cambiar número
            </button>
          </>
        )}

        {paso === "nombre" && (
          <>
            <label className="block text-sm font-semibold">¿Cómo te llamas?</label>
            <p className="text-xs text-inkmuted -mt-2">Primera vez con este número — creamos tu cuenta.</p>
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") verificar(); }}
              placeholder="Nombre y apellido"
              autoFocus
              className="w-full rounded-xl border border-sandline bg-sand/50 px-4 py-3.5 outline-none focus:border-brand"
            />
            <button
              onClick={verificar}
              disabled={busy || nombre.trim().length < 3}
              className="w-full rounded-2xl bg-brand text-white py-3.5 font-semibold disabled:opacity-40"
            >
              {busy ? "Creando cuenta…" : "Crear cuenta e ingresar"}
            </button>
          </>
        )}

        {error && (
          <p className="rounded-xl bg-coral-tint border border-[#f5c9bf] text-[#b33c2b] text-sm p-3">{error}</p>
        )}
      </div>

      <p className="text-center text-xs text-inkmuted">
        Profesionales demo: usa el teléfono del seed (ver Backoffice → Profesionales).
      </p>
    </main>
  );
}
