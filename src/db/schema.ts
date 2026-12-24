// src/db/schema.ts
// Trading Journal: Drizzle ORM + Postgres (Supabase / Neon)
//
// Decisiones clave:
// - Precios y dinero en `numeric` (nunca float): evita errores de redondeo.
// - Todas las fechas en UTC (timestamptz); la zona horaria se aplica solo al mostrar.
// - Se guardan datos "crudos" del broker; las métricas (R, win rate, etc.) se
//   calculan en funciones puras y testeadas, no se guardan en la tabla.
// - `userId` viene del proveedor de auth (Auth.js o Supabase Auth).

import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  numeric,
  date,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ---------- Enums ---------- */

export const platformEnum = pgEnum("platform", ["MT4", "MT5", "MANUAL"]);
export const accountTypeEnum = pgEnum("account_type", ["DEMO", "REAL"]);
export const sideEnum = pgEnum("side", ["BUY", "SELL"]);
export const emotionEnum = pgEnum("emotion", [
  "CALM",
  "ANXIOUS",
  "FOMO",
  "REVENGE",
  "OVERCONFIDENT",
  "BORED",
]);

/* ---------- Cuentas ---------- */

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    broker: text("broker"),
    platform: platformEnum("platform").notNull(),
    type: accountTypeEnum("type").notNull(),
    currency: text("currency").notNull().default("USD"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)]
);

/* ---------- Setups (estrategias / patrones) ---------- */

export const setups = pgTable(
  "setups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(), // ej. "Retroceso a soporte"
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("setups_user_name_uq").on(t.userId, t.name)]
);

/* ---------- Importaciones (lotes de MT4/MT5) ---------- */

export const imports = pgTable("imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  tradesFound: integer("trades_found").notNull().default(0),
  tradesInserted: integer("trades_inserted").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/* ---------- Operaciones ---------- */

export const trades = pgTable(
  "trades",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    importId: uuid("import_id").references(() => imports.id, {
      onDelete: "set null",
    }),
    setupId: uuid("setup_id").references(() => setups.id, {
      onDelete: "set null",
    }),

    // Datos del broker
    externalTicket: text("external_ticket"), // ticket de MT4/MT5, para evitar duplicados
    symbol: text("symbol").notNull(), // "EURUSD", "XAUUSD"
    side: sideEnum("side").notNull(),
    volume: numeric("volume", { precision: 10, scale: 2 }).notNull(), // lotes
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }), // null = abierta
    entryPrice: numeric("entry_price", { precision: 14, scale: 5 }).notNull(),
    exitPrice: numeric("exit_price", { precision: 14, scale: 5 }),
    stopLoss: numeric("stop_loss", { precision: 14, scale: 5 }),
    takeProfit: numeric("take_profit", { precision: 14, scale: 5 }),
    commission: numeric("commission", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    swap: numeric("swap", { precision: 12, scale: 2 }).notNull().default("0"),
    profit: numeric("profit", { precision: 12, scale: 2 }), // bruto, en moneda de la cuenta

    // Datos del diario (lo que aporta valor)
    reason: text("reason"), // por qué entraste
    notes: text("notes"), // reflexión posterior
    emotion: emotionEnum("emotion"),
    followedPlan: boolean("followed_plan"), // null = sin evaluar

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Reimportar el mismo reporte no duplica operaciones
    uniqueIndex("trades_account_ticket_uq").on(t.accountId, t.externalTicket),
    index("trades_account_opened_idx").on(t.accountId, t.openedAt),
    index("trades_symbol_idx").on(t.symbol),
  ]
);

/* ---------- Capturas de gráfico ---------- */

export const tradeScreenshots = pgTable("trade_screenshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  tradeId: uuid("trade_id")
    .notNull()
    .references(() => trades.id, { onDelete: "cascade" }),
  url: text("url").notNull(), // Supabase Storage / S3 / Vercel Blob
  caption: text("caption"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/* ---------- Plan de trading (versionado) ---------- */

export const tradingPlans = pgTable(
  "trading_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    version: integer("version").notNull(),
    content: text("content").notNull(), // el plan en texto/markdown
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("plans_user_version_uq").on(t.userId, t.version)]
);

/* ---------- Revisiones con IA ---------- */

export const aiReviews = pgTable(
  "ai_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    accountId: uuid("account_id").references(() => accounts.id, {
      onDelete: "cascade",
    }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    summary: text("summary").notNull(),
    findings: jsonb("findings").notNull(), // [{ tipo, descripcion, tradeIds }]
    model: text("model").notNull(),
    planId: uuid("plan_id").references(() => tradingPlans.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("ai_reviews_user_period_idx").on(t.userId, t.periodStart)]
);

/* ---------- Estrategias del laboratorio ---------- */

// Guarda el formulario tal como se envió, no los resultados: al abrirla se vuelve a
// probar con los datos del momento, y parseLabForm valida todo otra vez.
export const labStrategies = pgTable(
  "lab_strategies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    params: jsonb("params").$type<Record<string, string>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("lab_strategies_user_name_uq").on(t.userId, t.name)]
  // Con RLS y sin políticas, la clave pública de Supabase no puede leer la tabla.
  // La app no se ve afectada: se conecta con un usuario que se salta RLS.
).enableRLS();

/* ---------- Uso de la API de IA (control de gasto) ---------- */

// Una fila por intento de revisión. Sirve para aplicar límites por usuario
// y globales antes de llamar a la API de Claude.
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    kind: text("kind").notNull().default("review"), // UsageKind en lib/ai/limits.ts
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("ai_usage_created_idx").on(t.createdAt),
    index("ai_usage_user_created_idx").on(t.userId, t.createdAt),
  ]
);

/* ---------- Análisis de mercado con IA ---------- */

// Los análisis se comparten entre usuarios: no contienen datos personales, y un mismo
// análisis se reutiliza un rato para no repetir la llamada a la IA.
// Guarda lo necesario para medir después si el análisis acertó (sesgo, precio y vela de referencia).
export const marketAnalyses = pgTable(
  "market_analyses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(), // quién lo generó, solo para auditoría
    symbol: text("symbol").notNull(), // "EURUSD" | "XAUUSD"
    interval: text("interval").notNull(), // "1h" | "4h" | "1day"
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastCandleAt: timestamp("last_candle_at", { withTimezone: true }).notNull(),
    lastPrice: numeric("last_price", { precision: 14, scale: 5 }).notNull(),
    atr: numeric("atr", { precision: 14, scale: 5 }),
    bias: text("bias").notNull(), // "alcista" | "bajista" | "neutral"
    stale: boolean("stale").notNull().default(false),
    result: jsonb("result").notNull(),
    model: text("model").notNull(),
  },
  (t) => [
    index("market_analyses_pair_created_idx").on(t.symbol, t.interval, t.createdAt),
    index("market_analyses_created_idx").on(t.createdAt),
  ]
);

/* ---------- Chat sobre un análisis ---------- */

// Conversaciones del usuario, cada una sobre un gráfico. Se guardan para retomarlas.
export const chatThreads = pgTable(
  "chat_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    // El gráfico sobre el que se conversa. La IA lee sus datos en vivo en cada mensaje.
    symbol: text("symbol").notNull().default("EURUSD"),
    interval: text("interval").notNull().default("1h"),
    // Heredado de la primera versión del chat (una conversación por análisis).
    // Las conversaciones nuevas no lo usan.
    analysisId: uuid("analysis_id").references(() => marketAnalyses.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("chat_threads_user_updated_idx").on(t.userId, t.updatedAt)]
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => chatThreads.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // "user" | "assistant"
    content: text("content").notNull(),
    model: text("model"), // solo en las respuestas de la IA
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("chat_messages_thread_created_idx").on(t.threadId, t.createdAt)]
);
