import { LabComparison } from "@/components/lab-comparison";
import { LabExplain } from "@/components/lab-explain";
import { LabForm } from "@/components/lab-form";
import { LabResults } from "@/components/lab-results";
import { SavedStrategies, SaveStrategyForm } from "@/components/lab-strategies";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import { countUserToday } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { parseLabForm, type LabRequest, type LabValues } from "@/lib/backtest/form";
import { compareWithReal } from "@/lib/backtest/real";
import { runLab } from "@/lib/backtest/run";
import { SYMBOLS } from "@/lib/market/types";
import { MarketDataError } from "@/lib/market/twelvedata";
import { h1Class, mutedText, noticeError, noticeOk, noticeWarn, pageClass } from "@/lib/ui";
import { listCompareOptions, listSetupTrades, listStrategies } from "./queries";

// Descargar miles de velas y llamar a Claude puede tardar.
export const maxDuration = 60;

async function Results({
  request,
  values,
  userId,
}: {
  request: LabRequest;
  values: LabValues;
  userId: string;
}) {
  const limits = parseLimits(process.env);
  const [result, realTrades, usedToday] = await Promise.all([
    runLab(request).catch((error: unknown) => {
      if (error instanceof MarketDataError) return error;
      throw error;
    }),
    request.compare ? listSetupTrades(userId, request.compare) : null,
    limits.enabled ? countUserToday(userId, "lab") : 0,
  ]);

  if (result instanceof MarketDataError) {
    return (
      <p role="alert" className={`${noticeError} mt-6`}>
        {result.message}
      </p>
    );
  }

  return (
    <>
      <LabResults {...result} />
      {realTrades && (
        <LabComparison
          real={compareWithReal(realTrades, request.symbol)}
          test={result.test}
          pair={SYMBOLS[request.symbol].label}
        />
      )}
      {limits.enabled && (
        // La clave borra la explicación anterior al probar otra estrategia.
        <LabExplain
          key={JSON.stringify(values)}
          values={values}
          remaining={remainingToday(limits, usedToday, "lab")}
        />
      )}
      <SaveStrategyForm values={values} />
    </>
  );
}

export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const form = parseLabForm(params);

  const [strategies, compareOptions] = await Promise.all([
    listStrategies(user.id),
    listCompareOptions(user.id),
  ]);

  return (
    <main className={pageClass}>
      <h1 className={h1Class}>Laboratorio</h1>
      <p className={`${mutedText} mt-1 max-w-2xl`}>
        Define unas reglas y mira cómo les habría ido con precios históricos, costos incluidos.
      </p>

      <p className={`${noticeWarn} mt-5`}>
        Resultados pasados no garantizan resultados futuros. Es una simulación con fines
        educativos: no incluye swap ni deslizamiento, y no es una recomendación de operar.
      </p>

      {typeof params.error === "string" && (
        <p role="alert" className={`${noticeError} mt-4`}>
          {params.error}
        </p>
      )}
      {params.ok === "saved" && (
        <p role="status" className={`${noticeOk} mt-4`}>
          Estrategia guardada.
        </p>
      )}
      {form.status === "invalid" && (
        <p role="alert" className={`${noticeError} mt-4`}>
          Revisa los campos marcados antes de probar la estrategia.
        </p>
      )}

      <div className="mt-6">
        {/* La clave reinicia el formulario cuando cambia la URL (por ejemplo, al volver atrás). */}
        <LabForm
          key={JSON.stringify(form.values)}
          values={form.values}
          errors={form.status === "invalid" ? form.errors : undefined}
          compareOptions={compareOptions}
        />
      </div>

      {form.status === "ok" && (
        <Results request={form.request} values={form.values} userId={user.id} />
      )}

      <SavedStrategies strategies={strategies} />
    </main>
  );
}
