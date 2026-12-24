import { atr } from "@/lib/market/indicators";
import { SYMBOLS, type Candle } from "@/lib/market/types";
import { CONTRACT_SIZE } from "./contracts";
import { computeSignals } from "./signals";
import type {
  BacktestConfig,
  BacktestTrade,
  ExecutionConfig,
  ExitReason,
  Side,
  Signal,
} from "./types";

// Supuestos del simulador:
// - Las velas están cerradas, ordenadas, y sus precios son bid (como en MT4/MT5).
//   Se compra a bid + spread y se vende a bid; al cerrar, al revés.
// - Dentro de una vela no se sabe qué precio llegó primero: ante la duda, el stop.
// - El take profit nunca se ejecuta a un precio mejor que el pedido.
// - No se simulan swap ni deslizamiento (salvo el hueco de apertura contra el stop).

type Position = { side: Side; openedAt: Date; entry: number; stop: number; take: number };
type Exit = { price: number; reason: ExitReason };

// Evita guardar "-0.00".
const money = (n: number) => n.toFixed(2).replace(/^-0\.00$/, "0.00");

function assertConfig(c: ExecutionConfig) {
  const positive = { volume: c.volume, stopAtr: c.stopAtr, takeAtr: c.takeAtr };
  for (const [name, value] of Object.entries(positive)) {
    if (!(Number.isFinite(value) && value > 0)) throw new RangeError(`${name} debe ser mayor que 0.`);
  }
  const costs = { spread: c.spread, commissionPerLot: c.commissionPerLot };
  for (const [name, value] of Object.entries(costs)) {
    if (!(Number.isFinite(value) && value >= 0)) throw new RangeError(`${name} no puede ser negativo.`);
  }
  if (!Number.isInteger(c.atrPeriod) || c.atrPeriod < 1) {
    throw new RangeError("atrPeriod debe ser un entero mayor o igual a 1.");
  }
}

function assertCandles(candles: Candle[]) {
  for (let i = 1; i < candles.length; i++) {
    if (!(candles[i].time.getTime() > candles[i - 1].time.getTime())) {
      throw new RangeError("Las velas deben ir de la más vieja a la más nueva, sin repetirse.");
    }
  }
}

function findExit(p: Position, candle: Candle, toAsk: (bid: number) => number): Exit | null {
  if (p.side === "BUY") {
    // Una compra se cierra al bid, el precio de la vela.
    if (candle.open <= p.stop) return { price: candle.open, reason: "stopGap" };
    if (candle.low <= p.stop) return { price: p.stop, reason: "stop" };
    if (candle.high >= p.take) return { price: p.take, reason: "take" };
    return null;
  }
  // Una venta se cierra al ask.
  if (toAsk(candle.open) >= p.stop) return { price: toAsk(candle.open), reason: "stopGap" };
  if (toAsk(candle.high) >= p.stop) return { price: p.stop, reason: "stop" };
  if (toAsk(candle.low) <= p.take) return { price: p.take, reason: "take" };
  return null;
}

// Ejecuta unas señales ya calculadas. signals[i] es la señal al cierre de la vela i.
export function simulate(
  candles: Candle[],
  signals: Signal[],
  config: ExecutionConfig
): BacktestTrade[] {
  assertConfig(config);
  assertCandles(candles);
  if (signals.length !== candles.length) {
    throw new RangeError("Debe haber una señal por vela.");
  }

  const { decimals } = SYMBOLS[config.symbol];
  // Los precios se redondean a los decimales del par, como en el broker.
  const round = (price: number) => Number(price.toFixed(decimals));
  const toAsk = (bid: number) => round(bid + config.spread);
  const atrSeries = atr(candles, config.atrPeriod);

  const trades: BacktestTrade[] = [];
  let position: Position | null = null;

  const record = (p: Position, exit: Exit | null, closedAt: Date | null) => {
    const units = config.volume * CONTRACT_SIZE[config.symbol];
    const move = exit === null ? null : (exit.price - p.entry) * (p.side === "BUY" ? 1 : -1);
    trades.push({
      id: `bt-${trades.length + 1}`,
      symbol: config.symbol,
      side: p.side,
      volume: String(config.volume),
      openedAt: p.openedAt,
      closedAt,
      entryPrice: p.entry.toFixed(decimals),
      exitPrice: exit === null ? null : exit.price.toFixed(decimals),
      stopLoss: p.stop.toFixed(decimals),
      takeProfit: p.take.toFixed(decimals),
      profit: move === null ? null : money(move * units),
      // En negativo, como en los informes de MT5: las métricas la suman al beneficio.
      commission: money(-config.commissionPerLot * config.volume),
      swap: "0",
      emotion: null,
      followedPlan: null,
      exitReason: exit?.reason ?? null,
    });
  };

  for (let i = 1; i < candles.length; i++) {
    const candle = candles[i];
    const side = signals[i - 1];
    const range = atrSeries[i - 1];

    // Entrada en la apertura, solo con información de la vela anterior.
    if (position === null && side !== null && range !== null) {
      const dir = side === "BUY" ? 1 : -1;
      const entry = side === "BUY" ? toAsk(candle.open) : round(candle.open);
      const stop = round(entry - dir * config.stopAtr * range);
      const take = round(entry + dir * config.takeAtr * range);
      // Sin volatilidad no hay distancia de stop ni riesgo medible: no se opera.
      if (stop !== entry && take !== entry) {
        position = { side, openedAt: candle.time, entry, stop, take };
      }
    }

    // La vela de entrada también puede tocar el stop o el take profit.
    if (position !== null) {
      const exit = findExit(position, candle, toAsk);
      if (exit !== null) {
        // Solo se conoce la vela del cierre, no el minuto: se guarda su hora de inicio.
        record(position, { ...exit, price: round(exit.price) }, candle.time);
        position = null;
      }
    }
  }

  if (position !== null) record(position, null, null);
  return trades;
}

export function runBacktest(candles: Candle[], config: BacktestConfig): BacktestTrade[] {
  return simulate(candles, computeSignals(candles, config.strategy), config);
}
