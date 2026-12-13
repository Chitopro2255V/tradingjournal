"use client";

import { useEffect, useState } from "react";

// Anima un número desde 0 hasta su valor. Respeta "reducir movimiento".
export function CountUp({
  value,
  decimals = 2,
  suffix = "",
  signed = false,
  duration = 900,
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  signed?: boolean;
  duration?: number;
}) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const total = reduce ? 0 : duration;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const t = total === 0 ? 1 : Math.min(1, (now - start) / total);
      setShown(value * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  const sign = signed && shown > 0 ? "+" : "";
  return <span>{`${sign}${shown.toFixed(decimals)}${suffix}`}</span>;
}
