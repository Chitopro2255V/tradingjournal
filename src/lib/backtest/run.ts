import { fetchCandles } from "@/lib/market/twelvedata";
import { tradableCandles } from "./candles";
import type { LabRequest } from "./form";
import { splitBacktest } from "./split";

// Descarga las velas y prueba la estrategia. La usan la página y la explicación con IA,
// para que ambas vean lo mismo. Lanza MarketDataError si fallan los datos.
export async function runLab({ symbol, interval, history, config }: LabRequest) {
  const candles = await fetchCandles(symbol, interval, { count: history });
  return splitBacktest(tradableCandles(candles, interval, new Date()), config);
}
