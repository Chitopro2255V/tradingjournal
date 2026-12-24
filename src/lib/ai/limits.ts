// Límites de uso de la API de Claude. Todos se pueden cambiar con variables de
// entorno (por ejemplo en Vercel) sin tocar el código.

export type UsageKind = "review" | "analysis" | "lab" | "chat";

export type AiLimits = {
  enabled: boolean; // interruptor general: AI_REVIEWS_ENABLED=false apaga toda la IA
  userDaily: number; // revisiones por usuario cada 24 h
  analysisUserDaily: number; // análisis de mercado por usuario cada 24 h
  labUserDaily: number; // explicaciones del laboratorio por usuario cada 24 h
  chatUserDaily: number; // mensajes de chat por usuario cada 24 h
  globalDaily: number; // revisiones + análisis + laboratorio entre TODOS los usuarios cada 24 h
  globalMonthly: number; // revisiones + análisis + laboratorio entre TODOS los usuarios cada 30 días
  chatGlobalDaily: number; // mensajes de chat entre TODOS los usuarios cada 24 h
  chatGlobalMonthly: number; // mensajes de chat entre TODOS los usuarios cada 30 días
  cooldownSeconds: number; // espera entre dos revisiones/análisis del mismo usuario
  chatCooldownSeconds: number; // espera entre dos mensajes de chat del mismo usuario
};

export const DEFAULT_LIMITS: AiLimits = {
  enabled: true,
  userDaily: 3,
  analysisUserDaily: 5,
  labUserDaily: 5,
  chatUserDaily: 15,
  globalDaily: 20,
  globalMonthly: 200,
  chatGlobalDaily: 100,
  chatGlobalMonthly: 1000,
  cooldownSeconds: 45,
  chatCooldownSeconds: 3,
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
    labUserDaily: toInt(env.AI_LIMIT_LAB_DAILY, DEFAULT_LIMITS.labUserDaily),
    chatUserDaily: toInt(env.AI_LIMIT_CHAT_DAILY, DEFAULT_LIMITS.chatUserDaily),
    globalDaily: toInt(env.AI_LIMIT_GLOBAL_DAILY, DEFAULT_LIMITS.globalDaily),
    globalMonthly: toInt(env.AI_LIMIT_GLOBAL_MONTHLY, DEFAULT_LIMITS.globalMonthly),
    chatGlobalDaily: toInt(env.AI_LIMIT_CHAT_GLOBAL_DAILY, DEFAULT_LIMITS.chatGlobalDaily),
    chatGlobalMonthly: toInt(env.AI_LIMIT_CHAT_GLOBAL_MONTHLY, DEFAULT_LIMITS.chatGlobalMonthly),
    cooldownSeconds: toInt(env.AI_COOLDOWN_SECONDS, DEFAULT_LIMITS.cooldownSeconds),
    chatCooldownSeconds: toInt(env.AI_CHAT_COOLDOWN_SECONDS, DEFAULT_LIMITS.chatCooldownSeconds),
  };
}

// Las revisiones, los análisis y el laboratorio comparten presupuesto global; el chat tiene el suyo,
// porque son muchas más llamadas, mucho más pequeñas.
export function budgetKinds(kind: UsageKind): UsageKind[] {
  return kind === "chat" ? ["chat"] : ["review", "analysis", "lab"];
}

// Conteos de uso. Se miden DESPUÉS de reservar el intento actual, así que ya
// incluyen la solicitud en curso; "userPrevAt" es el intento anterior del usuario
// dentro del mismo grupo de presupuesto.
export type UsageSnapshot = {
  userDay: number; // solo del tipo pedido
  globalDay: number; // de todo el grupo
  globalMonth: number; // de todo el grupo
  userPrevAt: Date | null;
};

export type LimitReason = "disabled" | "cooldown" | "user_daily" | "global_daily" | "global_monthly";

export type LimitDecision = { ok: true } | { ok: false; reason: LimitReason; message: string };

function rulesFor(limits: AiLimits, kind: UsageKind) {
  switch (kind) {
    case "analysis":
      return { user: limits.analysisUserDaily, day: limits.globalDaily, month: limits.globalMonthly, cooldown: limits.cooldownSeconds, noun: "análisis", what: "La IA" };
    case "lab":
      return { user: limits.labUserDaily, day: limits.globalDaily, month: limits.globalMonthly, cooldown: limits.cooldownSeconds, noun: "explicaciones del laboratorio", what: "La IA" };
    case "chat":
      return { user: limits.chatUserDaily, day: limits.chatGlobalDaily, month: limits.chatGlobalMonthly, cooldown: limits.chatCooldownSeconds, noun: "mensajes de chat", what: "El chat con IA" };
    default:
      return { user: limits.userDaily, day: limits.globalDaily, month: limits.globalMonthly, cooldown: limits.cooldownSeconds, noun: "revisiones", what: "La IA" };
  }
}

export function checkLimits(
  limits: AiLimits,
  usage: UsageSnapshot,
  now: Date,
  kind: UsageKind = "review"
): LimitDecision {
  const rules = rulesFor(limits, kind);

  if (!limits.enabled) {
    return {
      ok: false,
      reason: "disabled",
      message: "Las funciones de IA están desactivadas temporalmente.",
    };
  }

  if (usage.userPrevAt) {
    const elapsed = (now.getTime() - usage.userPrevAt.getTime()) / 1000;
    if (elapsed < rules.cooldown) {
      const wait = Math.ceil(rules.cooldown - elapsed);
      return {
        ok: false,
        reason: "cooldown",
        message: `Espera ${wait} ${wait === 1 ? "segundo" : "segundos"} antes de enviar otra.`,
      };
    }
  }

  if (usage.userDay > rules.user) {
    return {
      ok: false,
      reason: "user_daily",
      message: `Ya usaste tus ${rules.user} ${rules.noun} de hoy. Vuelve mañana.`,
    };
  }

  if (usage.globalDay > rules.day) {
    return {
      ok: false,
      reason: "global_daily",
      message: `${rules.what} alcanzó hoy su límite de uso, compartido entre todos los usuarios. Vuelve mañana.`,
    };
  }

  if (usage.globalMonth > rules.month) {
    return {
      ok: false,
      reason: "global_monthly",
      message: `${rules.what} alcanzó su límite de uso de este mes.`,
    };
  }

  return { ok: true };
}

// Cuántas le quedan hoy a un usuario (conteo sin intento en curso).
export function remainingToday(limits: AiLimits, userDay: number, kind: UsageKind = "review"): number {
  return Math.max(0, rulesFor(limits, kind).user - userDay);
}
