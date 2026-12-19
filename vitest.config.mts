import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// El alias "@" permite que las pruebas importen igual que el código de la app.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
