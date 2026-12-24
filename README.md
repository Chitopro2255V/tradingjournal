# Trading Journal

Diario de trading para forex y oro. Registra o importa tus operaciones, mide cómo te va, y prueba
estrategias con precios históricos. La interfaz está en español.

> Es una herramienta educativa. No da asesoría financiera, y los resultados pasados no garantizan
> resultados futuros.

## Qué incluye

| Página | Para qué sirve |
| --- | --- |
| `/dashboard` | Resultado neto, aciertos, factor de ganancia, R promedio y caída máxima, por cuenta |
| `/trades` | Operaciones y su diario: motivo, emoción, plan y setup |
| `/import` | Importa el informe HTML del historial de MetaTrader 5 |
| `/analysis` | Gráfico, análisis técnico con IA y chat |
| `/reviews` | Revisión con IA de tus hábitos al operar |
| `/plan` | Tu plan de trading, con versiones |
| `/lab` | Laboratorio: prueba reglas con datos históricos, guárdalas, compáralas con tus setups y pide una explicación con IA |

## Puesta en marcha

Necesitas Node.js 24, un proyecto de [Supabase](https://supabase.com) y claves de
[Claude](https://platform.claude.com) y [Twelve Data](https://twelvedata.com).

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia `.env.example` a `.env` y a `.env.local`, y rellena los valores. Drizzle lee el primero y
   Next.js el segundo. Git ignora ambos: no subas claves.

3. Crea las tablas:

   ```bash
   npx drizzle-kit migrate
   ```

4. Arranca la app y abre <http://localhost:3000>:

   ```bash
   npm run dev
   ```

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas. Usan una base de datos en memoria: no tocan la tuya ni llaman a servicios externos |
| `npm run lint` | Revisión de estilo |
| `npm run build` | Compila para producción |
| `npx drizzle-kit generate` | Crea una migración después de cambiar `src/db/schema.ts` |
| `npx drizzle-kit migrate` | Aplica las migraciones pendientes a la base de `DATABASE_URL` |

Aplica las migraciones antes de publicar una versión que las necesite.

## Estructura

```text
src/app/(app)/      Páginas con sesión, con sus acciones del servidor
src/components/     Componentes de interfaz
src/db/             Esquema y migraciones (Drizzle, PostgreSQL)
src/lib/metrics/    Métricas de operaciones, en funciones puras
src/lib/market/     Precios de Twelve Data e indicadores
src/lib/backtest/   Motor del laboratorio, en funciones puras
src/lib/ai/         Llamadas a Claude, instrucciones y límites de gasto
tests/              Pruebas unitarias, de interfaz y de integración
```

## Cómo simula el laboratorio

- La señal se calcula al cierre de una vela y la entrada ocurre en la apertura de la siguiente.
- Si una vela toca el stop y el take profit, cuenta el stop. Si abre más allá del stop, sale a la apertura.
- Hay una sola posición a la vez, con lotes fijos, spread y comisión. No simula swap ni deslizamiento.
- Descarta la vela en curso y los fines de semana, que el proveedor incluye con precios casi quietos.
- Separa el 70 % inicial de los datos, para ajustar, del 30 % final, para comprobar.
- Tamaño por lote: 100 000 unidades en EURUSD y 100 onzas en XAUUSD. Confírmalo con tu broker en
  `src/lib/backtest/contracts.ts`.

## Gasto en IA

Cada usuario tiene un cupo diario por función, y hay topes globales por día y por mes. Se cambian con
las variables `AI_LIMIT_*` de `.env.example`. `AI_REVIEWS_ENABLED=false` apaga toda la IA.
