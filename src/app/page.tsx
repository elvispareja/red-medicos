import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-lg min-h-screen flex flex-col justify-center px-6 py-10 gap-8">
      <header className="text-center space-y-2">
        <div className="text-5xl">🏥</div>
        <h1 className="text-3xl font-bold tracking-tight">Red Médicos</h1>
        <p className="text-slate-500">
          Profesionales de la salud verificados, a domicilio en Quito.
        </p>
      </header>

      <nav className="grid gap-4">
        <Link
          href="/paciente"
          className="rounded-2xl bg-emerald-600 text-white p-5 shadow hover:bg-emerald-700 transition"
        >
          <div className="text-lg font-semibold">Soy paciente</div>
          <div className="text-emerald-100 text-sm">
            Solicita atención médica en tu casa, ahora o programada
          </div>
        </Link>

        <Link
          href="/pro"
          className="rounded-2xl bg-indigo-600 text-white p-5 shadow hover:bg-indigo-700 transition"
        >
          <div className="text-lg font-semibold">Soy profesional de la salud</div>
          <div className="text-indigo-100 text-sm">
            Recibe solicitudes cercanas y gestiona tus servicios
          </div>
        </Link>

        <Link
          href="/admin"
          className="rounded-2xl bg-slate-800 text-white p-5 shadow hover:bg-slate-900 transition"
        >
          <div className="text-lg font-semibold">Backoffice</div>
          <div className="text-slate-300 text-sm">
            Verificación de credenciales SENESCYT / ACESS
          </div>
        </Link>
      </nav>

      <footer className="text-center text-xs text-slate-400">
        MVP de demostración · Los datos de salud se tratan conforme a la LOPDP
        (Ecuador)
      </footer>
    </main>
  );
}
