"use client";

import { useActionState } from "react";
import { explainBacktest } from "@/app/(app)/lab/actions";
import type { LabExplanation } from "@/lib/ai/lab-explanation";
import type { LabValues } from "@/lib/backtest/form";
import { badge, card, h2Class, mutedText, noticeError, primaryButton } from "@/lib/ui";
import { IconSparkles } from "./icons";
import { HiddenLabFields } from "./lab-hidden-fields";
import { SubmitButton } from "./submit-button";

const evidenceBadge: Record<LabExplanation["evidence"], string> = {
  insuficiente: badge.warn,
  contradictoria: badge.warn,
  consistente: badge.info,
};

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="font-display font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export function LabExplain({ values, remaining }: { values: LabValues; remaining: number }) {
  const [state, action] = useActionState(explainBacktest, null);

  return (
    <section aria-labelledby="explicacion" className={`${card} mt-6 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="explicacion" className={h2Class}>
          Explicación con IA
        </h2>
        <span className={remaining > 0 ? badge.brand : badge.warn}>
          {remaining} {remaining === 1 ? "disponible" : "disponibles"} hoy
        </span>
      </div>

      <div aria-live="polite">
        {state?.ok === false && (
          <p role="alert" className={`${noticeError} mt-4`}>
            {state.message}
          </p>
        )}
        {state?.ok && (
          <div className="mt-4 space-y-5 text-sm leading-relaxed">
            <span className={evidenceBadge[state.explanation.evidence]}>
              evidencia {state.explanation.evidence}
            </span>
            <p className="text-base">{state.explanation.summary}</p>
            <ul className="space-y-3">
              {state.explanation.observations.map((o, i) => (
                <li key={i} className="rounded-xl border border-line p-4">
                  <p className="font-semibold">{o.title}</p>
                  <p className="mt-1 text-muted">{o.detail}</p>
                </li>
              ))}
            </ul>
            <List title="Qué comprobar después" items={state.explanation.next_checks} />
            <List title="Límites de esta prueba" items={state.explanation.caveats} />
            <p className="text-xs text-muted">
              Generado con {state.model}. Puede equivocarse y no es asesoría financiera. No se guarda:
              cópialo si quieres conservarlo.
            </p>
          </div>
        )}
      </div>

      {!state?.ok && (
        <form action={action} className="mt-3">
          <HiddenLabFields values={values} />
          <p className={mutedText}>Claude explica qué dicen estas cifras y qué no permiten concluir.</p>
          <SubmitButton pendingText="Analizando, puede tardar un poco..." className={`${primaryButton} mt-3`}>
            <IconSparkles className="size-4" />
            Explicar resultados
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
