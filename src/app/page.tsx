import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-lg min-h-screen flex flex-col justify-center px-6 py-10 gap-10">
      <header className="text-center space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-brand text-white grid place-items-center font-display text-3xl font-extrabold shadow-[0_10px_26px_rgba(15,95,92,0.28)]">
          +
        </div>
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-tint text-brand-dark px-4 py-1.5 text-xs font-semibold">
            Salud a domicilio · Quito, Ecuador
          </span>
          <h1 className="text-4xl font-bold tracking-tight">
            Un profesional de la salud, en tu puerta.
          </h1>
          <p className="text-inkmuted text-[15px] leading-relaxed">
            Verificados, geolocalizados y con tarifas protegidas.
            Ahora o programado.
          </p>
        </div>
      </header>

      <nav className="grid gap-3.5">
        <Link
          href="/login?rol=paciente"
          className="rounded-2xl bg-brand text-white p-5 shadow-[0_10px_26px_rgba(15,95,92,0.25)] hover:bg-brand-dark transition"
        >
          <div className="text-lg font-semibold">Soy paciente</div>
          <div className="text-brand-tint/90 text-sm">
            Solicita atención médica en tu casa, ahora o programada
          </div>
        </Link>

        <Link
          href="/login?rol=profesional"
          className="rounded-2xl bg-white border border-sandline p-5 shadow-[0_1px_2px_rgba(28,43,42,0.05)] hover:border-brand transition"
        >
          <div className="text-lg font-semibold">Soy profesional de la salud</div>
          <div className="text-inkmuted text-sm">
            Recibe solicitudes cercanas y gestiona tus servicios
          </div>
        </Link>

        <Link
          href="/login?rol=admin"
          className="rounded-2xl bg-ink text-white p-5 hover:bg-black transition"
        >
          <div className="text-lg font-semibold">Backoffice</div>
          <div className="text-white/60 text-sm">
            Verificación de credenciales SENESCYT / ACESS
          </div>
        </Link>
      </nav>

      <footer className="flex flex-col items-center gap-2 text-center text-xs text-inkmuted">
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 font-medium">
          <span>✓ Credenciales SENESCYT / ACESS</span>
          <span>✓ Datos protegidos (LOPDP)</span>
          <span>✓ Banda de tarifas protegida</span>
        </div>
        <span className="text-inkmuted/70">MVP de demostración</span>
      </footer>
    </main>
  );
}
