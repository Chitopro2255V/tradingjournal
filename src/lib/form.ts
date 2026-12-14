import { redirect } from "next/navigation";
import { appendQuery } from "./url";

// Vuelve a la página del formulario con el mensaje de error en la URL.
// Respeta la query que la ruta ya traiga (por ejemplo ?symbol=EURUSD).
// redirect() lanza una excepción interna: no lo uses dentro de try/catch.
export function redirectWithError(path: string, message: string): never {
  redirect(appendQuery(path, { error: message }));
}
