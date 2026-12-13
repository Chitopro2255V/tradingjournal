// Límites de uso de la API de Claude. Todos se pueden cambiar con variables de
// entorno (por ejemplo en Vercel) sin tocar el código.

export type UsageKind = "review" | "analysis";

export type AiLimits = {
  enabled: boolean; // interruptor general: AI_REVIEWS_ENABLED=false apaga toda la IA
  userDaily: number; // revisiones por usuario cada 24 h
  analysisUserDaily: number; // análisis de mercado por usuario cada 24 h
  globalDaily: number; // llamadas entre TODOS los usuarios cada 24 h (todas las funciones)
  globalMonthly: number; // llamadas entre TODOS los usuarios cada 30 días
  cooldownSeconds: number; // espera mínima entre dos llamadas del mismo usuario
};

export const DEFAULT_LIMITS: AiLimits = {
  enabled: true,
  userDaily: 3,
  analysisUserDaily: 5,
  globalDaily: 20,
  globalMonthly: 200,
  cooldownSeconds: 45,
};

function toInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function parseLimits(env: Record<string, string | undefined>): AiLimits {
  return {
    enabled: (env.AI_REVIEWS_ENABLED ?? "true").trim().toLowerCase() !== "false",
    userDaily: toInt(env.AI_LIMIT_USER_DAILY, DEFAULT_LIMITS.userDaily),
    analysisUserDaily: toInt(env.AI_LIMIT_ANALYSIS_DAILY, DEFAULT_LIMITS.analysisUserDaily),
    globalDaily: toInt(env.AI_LIMIT_GLOBAL_DAILY, DEFAULT_LIMITS.globalDaily),
    globalMonthly: toInt(env.AI_LIMIT_GLOBAL_MONTHLY, DEFAULT_LIMITS.globalMonthly),
    cooldownSeconds: toInt(env.AI_COOLDOWN_SECONDS, DEFAULT_LIMITS.cooldownSeconds),
  };
}

// Conteos de uso. Se miden DESPUÉS de reservar el intento actual, así que ya
// incluyen la solicitud en curso; "userPrevAt" es el intento anterior del usuario.
// userDay cuenta solo el tipo pedido; los globales cuentan todos los tipos juntos,
// porque el gasto real es la suma de todo lo que llama a la API.
export type UsageSnapshot = {
  userDay: number;
  globalDay: number;
  globalMonth: number;
  userPrevAt: Date | null;
};

export type LimitReason = "disabled" | "cooldown" | "user_daily" | "global_daily" | "global_monthly";

export type LimitDecision = { ok: true } | { ok: false; reason: LimitReason; message: string };

const userLimit = (limits: AiLimits, kind: UsageKind) =>
  kind === "analysis" ? limits.analysisUserDaily : limits.userDaily;

const noun = (kind: UsageKind) => (kind === "analysis" ? "análisis" : "revisiones");

export function checkLimits(
  limits: AiLimits,
  usage: UsageSnapshot,
  now: Date,
  kind: UsageKind = "review"
): LimitDecision {
  if (!limits.enabled) {
    return {
      ok: false,
      reason: "disabled",
      message: "Las funciones de IA están desactivadas temporalmente.",
    };
  }

  if (usage.userPrevAt) {
    const elapsed = (now.getTime() - usage.userPrevAt.getTime()) / 1000;
    if (elapsed < limits.cooldownSeconds) {
      const wait = Math.ceil(limits.cooldownSeconds - elapsed);
      return {
        ok: false,
        reason: "cooldown",
        message: `Espera ${wait} segundos antes de pedir otra.`,
      };
    }
  }

  const max = userLimit(limits, kind);
  if (usage.userDay > max) {
    return {
      ok: false,
      reason: "user_daily",
      message: `Ya usaste tus ${max} ${noun(kind)} de hoy. Vuelve mañana.`,
    };
  }

  if (usage.globalDay > limits.globalDaily) {
    return {
      ok: false,
      reason: "global_daily",
      message:
        "La IA alcanzó hoy su límite de uso, compartido entre todos los usuarios. Vuelve mañana.",
    };
  }

  if (usage.globalMonth > limits.globalMonthly) {
    return {
      ok: false,
      reason: "global_monthly",
      message: "La IA alcanzó su límite de uso de este mes.",
    };
  }

  return { ok: true };
}

// Cuántas le quedan hoy a un usuario (conteo sin intento en curso).
export function remainingToday(limits: AiLimits, userDay: number, kind: UsageKind = "review"): number {
  return Math.max(0, userLimit(limits, kind) - userDay);
}
