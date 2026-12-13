import { describe, it, expect } from "vitest";
import {
  DEFAULT_LIMITS,
  checkLimits,
  parseLimits,
  remainingToday,
  type AiLimits,
  type UsageSnapshot,
} from "../src/lib/ai/limits";

const now = new Date("2026-12-13T12:00:00Z");
const L: AiLimits = {
  enabled: true,
  userDaily: 3,
  analysisUserDaily: 5,
  globalDaily: 20,
  globalMonthly: 200,
  cooldownSeconds: 45,
};

const usage = (p: Partial<UsageSnapshot> = {}): UsageSnapshot => ({
  userDay: 1,
  globalDay: 1,
  globalMonth: 1,
  userPrevAt: null,
  ...p,
});

describe("parseLimits", () => {
  it("usa valores por defecto conservadores si no hay variables", () => {
    expect(parseLimits({})).toEqual(DEFAULT_LIMITS);
    expect(DEFAULT_LIMITS.userDaily).toBeLessThanOrEqual(5);
    expect(DEFAULT_LIMITS.globalDaily).toBeLessThanOrEqual(50);
  });

  it("lee las variables de entorno", () => {
    expect(
      parseLimits({
        AI_LIMIT_USER_DAILY: "5",
        AI_LIMIT_GLOBAL_DAILY: "40",
        AI_LIMIT_GLOBAL_MONTHLY: "500",
        AI_COOLDOWN_SECONDS: "10",
        AI_LIMIT_ANALYSIS_DAILY: "8",
      })
    ).toMatchObject({ userDaily: 5, analysisUserDaily: 8, globalDaily: 40, globalMonthly: 500, cooldownSeconds: 10 });
  });

  it("ignora valores inválidos o negativos y usa el valor por defecto", () => {
    const p = parseLimits({ AI_LIMIT_USER_DAILY: "abc", AI_LIMIT_GLOBAL_DAILY: "-4", AI_LIMIT_GLOBAL_MONTHLY: "" });
    expect(p.userDaily).toBe(DEFAULT_LIMITS.userDaily);
    expect(p.globalDaily).toBe(DEFAULT_LIMITS.globalDaily);
    expect(p.globalMonthly).toBe(DEFAULT_LIMITS.globalMonthly);
  });

  it("permite un límite de 0 para bloquear del todo", () => {
    expect(parseLimits({ AI_LIMIT_USER_DAILY: "0" }).userDaily).toBe(0);
  });

  it("AI_REVIEWS_ENABLED=false apaga la función, sin importar mayúsculas", () => {
    expect(parseLimits({ AI_REVIEWS_ENABLED: "false" }).enabled).toBe(false);
    expect(parseLimits({ AI_REVIEWS_ENABLED: " FALSE " }).enabled).toBe(false);
    expect(parseLimits({ AI_REVIEWS_ENABLED: "true" }).enabled).toBe(true);
    expect(parseLimits({}).enabled).toBe(true);
  });
});

describe("checkLimits", () => {
  it("deja pasar dentro de los límites", () => {
    expect(checkLimits(L, usage(), now)).toEqual({ ok: true });
  });

  it("los conteos incluyen el intento actual: igual al límite todavía pasa", () => {
    expect(checkLimits(L, usage({ userDay: 3 }), now).ok).toBe(true);
    expect(checkLimits(L, usage({ userDay: 4 }), now)).toMatchObject({ ok: false, reason: "user_daily" });
  });

  it("bloquea si la función está desactivada", () => {
    expect(checkLimits({ ...L, enabled: false }, usage(), now)).toMatchObject({ ok: false, reason: "disabled" });
  });

  it("aplica el límite global diario aunque el usuario no haya usado nada", () => {
    expect(checkLimits(L, usage({ userDay: 1, globalDay: 21 }), now)).toMatchObject({
      ok: false,
      reason: "global_daily",
    });
  });

  it("aplica el límite global mensual", () => {
    expect(checkLimits(L, usage({ globalMonth: 201 }), now)).toMatchObject({
      ok: false,
      reason: "global_monthly",
    });
  });

  it("pide esperar si el intento anterior fue hace menos del tiempo de espera", () => {
    const prev = new Date(now.getTime() - 10_000);
    const d = checkLimits(L, usage({ userPrevAt: prev }), now);
    expect(d).toMatchObject({ ok: false, reason: "cooldown" });
    if (!d.ok) expect(d.message).toContain("35");
  });

  it("permite de nuevo cuando pasó el tiempo de espera", () => {
    const prev = new Date(now.getTime() - 46_000);
    expect(checkLimits(L, usage({ userPrevAt: prev }), now).ok).toBe(true);
  });

  it("con límite de usuario 0 nadie puede usarla", () => {
    expect(checkLimits({ ...L, userDaily: 0 }, usage({ userDay: 1 }), now)).toMatchObject({
      ok: false,
      reason: "user_daily",
    });
  });

  it("prioriza el apagado general sobre los demás motivos", () => {
    const d = checkLimits({ ...L, enabled: false }, usage({ userDay: 99, globalDay: 99 }), now);
    expect(d).toMatchObject({ ok: false, reason: "disabled" });
  });
});

describe("remainingToday", () => {
  it("resta lo usado y nunca baja de cero", () => {
    expect(remainingToday(L, 1)).toBe(2);
    expect(remainingToday(L, 3)).toBe(0);
    expect(remainingToday(L, 10)).toBe(0);
  });
});

describe("límites por tipo de uso", () => {
  it("los análisis tienen su propio límite diario por usuario", () => {
    expect(checkLimits(L, usage({ userDay: 5 }), now, "analysis").ok).toBe(true);
    expect(checkLimits(L, usage({ userDay: 6 }), now, "analysis")).toMatchObject({ ok: false, reason: "user_daily" });
    // el mismo conteo sí supera el límite de las revisiones (3)
    expect(checkLimits(L, usage({ userDay: 5 }), now, "review")).toMatchObject({ ok: false, reason: "user_daily" });
  });

  it("el mensaje nombra el tipo de uso", () => {
    const a = checkLimits(L, usage({ userDay: 6 }), now, "analysis");
    const r = checkLimits(L, usage({ userDay: 4 }), now, "review");
    if (!a.ok) expect(a.message).toContain("análisis");
    if (!r.ok) expect(r.message).toContain("revisiones");
  });

  it("los límites globales aplican igual a cualquier tipo", () => {
    expect(checkLimits(L, usage({ globalDay: 21 }), now, "analysis")).toMatchObject({ reason: "global_daily" });
    expect(checkLimits(L, usage({ globalMonth: 201 }), now, "analysis")).toMatchObject({ reason: "global_monthly" });
  });

  it("remainingToday usa el límite del tipo pedido", () => {
    expect(remainingToday(L, 1, "analysis")).toBe(4);
    expect(remainingToday(L, 1, "review")).toBe(2);
    expect(remainingToday(L, 1)).toBe(2);
  });
});
