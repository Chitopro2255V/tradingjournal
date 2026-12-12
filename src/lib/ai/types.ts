// Forma en que se guarda la revisión en ai_reviews.findings (jsonb).
// Los números #n del modelo ya vienen convertidos a ids reales de operación.
export type StoredFindings = {
  strengths: { title: string; detail: string }[];
  patterns: {
    title: string;
    detail: string;
    severity: "baja" | "media" | "alta";
    trades: { ref: number; id: string }[];
  }[];
  suggestions: { action: string; why: string }[];
  caveats: string[];
  tradeCount: number;
};
