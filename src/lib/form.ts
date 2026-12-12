import { redirect } from "next/navigation";

// Vuelve a la página del formulario con el mensaje de error en la URL.
// redirect() lanza una excepción interna: no lo uses dentro de try/catch.
export function redirectWithError(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}
