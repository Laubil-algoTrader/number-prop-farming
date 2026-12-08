# PropQuant Lab

Simulador Monte Carlo trade a trade y día a día para analizar, comparar y optimizar matemáticamente cuentas de firmas de fondeo (**Prop Firms** de Futuros y CFDs).

## Características principales

- **Motor Monte Carlo en Web Worker (60 FPS):** Corre de 1.000 a 10.000 iteraciones con barra de progreso y cancelación instantánea.
- **Módulo A · Estrategia (2 modos):**
  - *Paramétrico:* Win Rate, R:R, distribución Binomial / Normal con dispersión / Discreta editable, frecuencia fija o Poisson, freno diario por pérdidas consecutivas, riesgo diferenciado (Evaluación vs. Fondeada + reducción post-buffer), comisiones/slippage, slider de degradación de edge (*Haircut* 0–15%) y autocorrelación de rachas por cadena de Markov de 2 regímenes.
  - *Histórico Real (CSV / Pegar datos) + Combinador:* Comparación individual vs. combinada respetando el calendario compartido, matriz de correlación diaria y **Block Bootstrap** por días/semanas.
- **Módulo B · Motor de Reglas de Prop Firms + 7 Presets Editables:**
  - *FTMO CFD 2-Step ($100K)*, *FTMO Futures Pro ($50K)*, *FTMO Futures Growth ($50K)*, *LucidFlex ($50K · DLL ON / OFF)*, *LucidPro ($50K)* y *BrightFunded 2-Step ($100K)*.
  - Reglas completas: pago único o suscripción (cada 21 días hábiles), fee reembolsable, copy trading en paralelo (`x1–x5`), fases 0/1/2-Step, Drawdown `Estático` / `Trailing EOD` / `Trailing Intradía`, bloqueo de piso post-retiro, `Soft` / `Hard DLL`, consistencia dinámica, buffer obligatorio, payout caps y *flipping* con micro-riesgo.
- **Módulo D · Dashboard, Gráficos y Optimizador:**
  - Tabla comparativa ordenable con destacados por métrica y exportación a CSV.
  - Curva de Flujo de Caja Anual (*Fan Chart* P10–P90 superponible), Histograma de Retorno Anual (`$0` y Mediana) y Análisis de Sensibilidad (*Stress Test*).
  - **Optimizador de Riesgo (Heatmap):** Barrido automático Evaluación vs. Fondeada por `EV/Año`, `ROI/Cuenta` o `Eficiencia de Capital`.
- **Persistencia:** Guardado automático en `localStorage` + Exportar / Importar configuración JSON.

## Stack

- React 19 + TypeScript + Vite + Tailwind CSS v4
- Recharts + Lucide Icons
- Vitest (tests unitarios del motor de reglas)

## Uso local

```bash
npm install
npm run dev
```

### Tests y Build

```bash
npm run test:run
npm run typecheck
npm run build
```
