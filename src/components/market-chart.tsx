"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { TV_INTERVALS, TV_SYMBOLS } from "@/lib/market/chart";
import type { IntervalId, SymbolId } from "@/lib/market/types";

// El widget cambia de tema junto con la app (claro, oscuro o automático).
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const readDark = () => document.documentElement.classList.contains("dark");

// Gráfico interactivo del widget gratuito de TradingView. Muestra sus propios datos;
// los de Twelve Data se usan solo en el servidor para calcular el análisis.
export function MarketChart({
  symbol,
  interval,
  className = "h-[420px]",
}: {
  symbol: SymbolId;
  interval: IntervalId;
  className?: string;
}) {
  const dark = useSyncExternalStore(subscribeTheme, readDark, () => false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    widget.style.cssText = "height:calc(100% - 28px);width:100%";

    const credit = document.createElement("div");
    credit.className = "tradingview-widget-copyright";
    credit.style.cssText = "height:28px;font-size:12px;text-align:right;padding:6px 10px 0";
    credit.innerHTML =
      '<a href="https://es.tradingview.com/" rel="noopener nofollow" target="_blank">Gráfico de TradingView</a>';

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: TV_SYMBOLS[symbol],
      interval: TV_INTERVALS[interval],
      timezone: "Etc/UTC",
      theme: dark ? "dark" : "light",
      style: "1",
      locale: "es",
      allow_symbol_change: false,
      calendar: false,
      support_host: "https://www.tradingview.com",
    });

    container.replaceChildren(widget, credit, script);
    return () => container.replaceChildren();
  }, [symbol, interval, dark]);

  return (
    <div
      ref={ref}
      className={`tradingview-widget-container overflow-hidden rounded-2xl border border-line bg-surface-2 ${className}`}
    />
  );
}
