// El dinero se suma en centavos enteros para que 0.1 + 0.2 no dé 0.30000000000000004.
export function toCents(value: string): number {
  return Math.round(Number(value) * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}
