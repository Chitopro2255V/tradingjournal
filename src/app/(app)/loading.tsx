// Se muestra al instante al cambiar de pestaña, mientras llegan los datos.
export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando...</span>
      <div className="skeleton h-9 w-56" />
      <div className="skeleton mt-3 h-4 w-80 max-w-full" />
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="skeleton h-36 sm:col-span-2" />
        <div className="skeleton h-36" />
        <div className="skeleton h-36" />
      </div>
      <div className="skeleton mt-6 h-72" />
    </main>
  );
}
