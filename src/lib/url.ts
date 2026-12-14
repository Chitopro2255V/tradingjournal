// Añade parámetros a una ruta que puede traer ya su propia query.
export function appendQuery(path: string, params: Record<string, string>): string {
  const [base, existing = ""] = path.split("?");
  const query = new URLSearchParams(existing);
  for (const [key, value] of Object.entries(params)) query.set(key, value);
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}
