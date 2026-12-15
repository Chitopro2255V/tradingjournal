import { LoginForm } from "@/components/login-form";

// ?modo=registro abre el formulario directamente en "Crear cuenta" (lo usa la landing).
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string }>;
}) {
  const { modo } = await searchParams;
  return <LoginForm initialMode={modo === "registro" ? "signup" : "login"} />;
}
