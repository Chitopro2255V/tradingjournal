import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { SubmitButton } from "@/components/submit-button";
import { IconUpload } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import {
  card,
  h1Class,
  inputClass,
  labelClass,
  mutedText,
  noticeError,
  noticeOk,
  pageClass,
  primaryButton,
} from "@/lib/ui";
import { importMt5Report } from "./actions";

const steps = [
  { n: 1, title: "Abre el historial", text: "En MT5, pestaña Historial de la caja de herramientas." },
  { n: 2, title: "Elige el periodo", text: "Clic derecho, Periodo, y selecciona el rango que quieras." },
  { n: 3, title: "Guarda el informe", text: "Clic derecho, Informe, y guárdalo como HTML." },
];

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; found?: string; inserted?: string }>;
}) {
  const user = await requireUser();
  const { error, found, inserted } = await searchParams;

  const myAccounts = await db.select().from(accounts).where(eq(accounts.userId, user.id));

  const foundN = Number(found);
  const insertedN = Number(inserted);
  const showResult =
    found !== undefined &&
    inserted !== undefined &&
    Number.isInteger(foundN) &&
    Number.isInteger(insertedN);

  return (
    <main className={`${pageClass} max-w-3xl`}>
      <div className="fade-up">
        <h1 className={h1Class}>Importar desde MT5</h1>
        <p className={`${mutedText} mt-1`}>
          Sube el informe de historial y se registran tus operaciones cerradas. Si importas el
          mismo informe dos veces, no se duplican.
        </p>
      </div>

      {showResult && (
        <p role="status" className={`${noticeOk} fade-up mt-6`}>
          Se leyeron {foundN} operaciones: {insertedN} nuevas y {foundN - insertedN} que ya
          estaban registradas.{" "}
          <Link href="/trades" className="font-semibold underline underline-offset-4">
            Ver operaciones
          </Link>
        </p>
      )}

      <ol className="mt-6 grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li
            key={s.n}
            className={`${card} fade-up p-4`}
            style={{ "--i": i + 1 } as React.CSSProperties}
          >
            <span className="grid size-8 place-items-center rounded-full bg-linear-to-br from-brand to-brand-2 text-sm font-bold text-on-brand">
              {s.n}
            </span>
            <p className="mt-3 font-semibold">{s.title}</p>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </li>
        ))}
      </ol>

      {myAccounts.length === 0 ? (
        <div className={`${card} fade-up mt-6 p-6`} style={{ "--i": 4 } as React.CSSProperties}>
          <p className={mutedText}>Primero necesitas una cuenta.</p>
          <Link href="/accounts" className={`${primaryButton} mt-4`}>
            Crear mi primera cuenta
          </Link>
        </div>
      ) : (
        <form
          action={importMt5Report}
          className={`${card} fade-up mt-6 grid gap-5 p-5 sm:p-6`}
          style={{ "--i": 4 } as React.CSSProperties}
        >
          <div>
            <label htmlFor="accountId" className={labelClass}>
              Cuenta destino
            </label>
            <select id="accountId" name="accountId" required className={inputClass}>
              {myAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type === "DEMO" ? "demo" : "real"}, {a.platform})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="serverOffsetHours" className={labelClass}>
              Desfase horario del servidor de tu broker (horas respecto a UTC)
            </label>
            <input
              id="serverOffsetHours"
              name="serverOffsetHours"
              required
              inputMode="decimal"
              placeholder="2"
              className={inputClass}
            />
            <p className="mt-1.5 text-xs text-muted">
              El informe usa la hora del servidor del broker, no la tuya. Mira la hora que marca
              el Observador de mercado de MT5 y compárala con la hora UTC actual: si el servidor
              va 2 horas por delante, escribe 2. Algunos brokers cambian de desfase en verano; si
              tu informe abarca ese cambio, algunas operaciones pueden quedar corridas una hora.
            </p>
          </div>

          <div>
            <label htmlFor="report" className={labelClass}>
              Archivo del informe (.html)
            </label>
            <input
              id="report"
              name="report"
              type="file"
              accept=".html,.htm"
              required
              className="mt-1.5 block w-full rounded-xl border border-dashed border-line bg-surface-2/50 p-3 text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-brand/10 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand hover:file:bg-brand/20"
            />
          </div>

          {error && (
            <p role="alert" className={noticeError}>
              {error}
            </p>
          )}

          <div>
            <SubmitButton pendingText="Importando..." className={primaryButton}>
              <IconUpload className="size-4" />
              Importar operaciones
            </SubmitButton>
          </div>
        </form>
      )}
    </main>
  );
}
