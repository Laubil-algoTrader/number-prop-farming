import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';

export const METRIC_HELP: Record<string, { title: string; body: string }> = {
  expectancyR: {
    title: 'Expectancy en R',
    body: 'Ganancia matemática esperada por cada unidad de riesgo (1R) operada. Bruto = antes de comisiones y haircut; Neto = tras descontar fricción y degradación de edge.',
  },
  profitFactor: {
    title: 'Profit Factor (PF)',
    body: 'Cociente entre la suma de ganancias brutas y la suma de pérdidas brutas. Un PF > 1.0 indica ventaja positiva; entre 1.3 y 2.0 suele ser realista en trading sistemático.',
  },
  kelly: {
    title: 'Kelly Teórico (%)',
    body: 'Fracción óptima de capital por operación que maximiza la tasa geométrica de crecimiento en cuentas sin restricciones. En prop firms con drawdown acotado suele operarse muy por debajo de Half-Kelly.',
  },
  haircut: {
    title: 'Degradación de Edge (Haircut)',
    body: 'Penalización fuera de muestra (0% a 15%) para probar la robustez si tu estrategia real rinde peor que tu backtest por sobreajuste, cambios de volatilidad o ejecución.',
  },
  markov: {
    title: 'Autocorrelación de Rachas (Markov)',
    body: 'Modela cambios entre un régimen favorable y uno desfavorable manteniendo intacto el Win Rate promedio. Genera rachas perdedoras agrupadas más realistas que un Monte Carlo i.i.d.',
  },
  blockBootstrap: {
    title: 'Block Bootstrap por Días/Semanas',
    body: 'Remuestrea bloques contiguos de días de tu histórico real en lugar de trades aislados, preservando correlación intradía, regímenes de mercado y rachas entre sistemas combinados.',
  },
  netAnnual: {
    title: 'Neto / Año (Media, Mediana y P10–P90)',
    body: 'Flujo de caja neto acumulado en 252 días hábiles (retiros cobrados + reembolsos menos todos los fees, resets, suscripciones y activaciones). El rango P10–P90 cubre el 80% central de escenarios.',
  },
  accountsPerYear: {
    title: 'Cuentas / Año',
    body: 'Cantidad promedio de evaluaciones y resets consumidos en un año hábil (incluyendo el multiplicador de cuentas en paralelo).',
  },
  evalPassRate: {
    title: 'Tasa de Paso Eval (%) y P(≥1 Retiro)',
    body: 'Tasa de Paso Eval: probabilidad de aprobar todas las fases de evaluación con 1 cuenta. P(≥1 Retiro): probabilidad total desde la compra inicial de llegar a cobrar al menos 1 retiro.',
  },
  evPerAccount: {
    title: 'EV por Cuenta ($)',
    body: 'Valor esperado neto por cada evaluación/reset consumido (Neto total anual / Cuentas consumidas). Mide cuánto dinero neto genera en promedio cada bala invertida.',
  },
  roiPerAccount: {
    title: 'ROI por Cuenta (%)',
    body: 'Retorno porcentual sobre el costo total promedio pagado por cuenta (EV por cuenta / Fee promedio pagado incluyendo renovaciones y activación).',
  },
  worstCashP10: {
    title: 'Peor Caja p10 ($ y múltiplo de fees)',
    body: 'Valle de liquidez en el percentil 10 (solo 10% de los años sufren un bache peor). Representa el colchón real en efectivo recomendado para sobrevivir malas rachas sin quedarte sin capital.',
  },
  ruinRisk: {
    title: 'Riesgo de Año Negativo y Riesgo de Ruina',
    body: 'Año Negativo: % de simulaciones que terminan el año debajo de $0. Riesgo de Ruina: % de caminos donde el valle acumulado excede tu Capital Disponible configurado.',
  },
  daysToPayout: {
    title: 'Días Medianos al 1er Retiro',
    body: 'Días hábiles medianos transcurridos desde la compra de una cuenta hasta cobrar su primer retiro (condicionado a cuentas que logran retirar).',
  },
  capitalEfficiency: {
    title: 'Eficiencia de Capital',
    body: 'Ratio Neto Mediano Anual / |Peor Caja p10|. Mide cuántos dólares de ganancia mediana anual obtienes por cada dólar de colchón de liquidez p10 inmovilizado.',
  },
  costPerDd: {
    title: 'Costo por $1 de Drawdown Útil',
    body: 'Fee inicial dividido por el Max Drawdown real de la evaluación ($). Cuanto más bajo, más barato estás comprando cada dólar de riesgo operativo real.',
  },
  trailingEod: {
    title: 'Trailing EOD vs Intradía vs Estático',
    body: 'Estático: piso fijo desde balance inicial. Trailing EOD: el piso sube solo al cierre del día y se congela al alcanzar el nivel de bloqueo o tras el 1er retiro. Trailing Intradía: sube en tiempo real con cada pico flotante/trade.',
  },
  dllMode: {
    title: 'Daily Loss Limit (Soft vs Hard)',
    body: 'Soft DLL: la plataforma cierra y pausa tu operativa hasta el día siguiente sin quemar la cuenta. Hard DLL: tocar el límite diario quema la cuenta inmediatamente.',
  },
  consistency: {
    title: 'Regla de Consistencia Dinámica',
    body: 'Ningún día individual puede superar X% del beneficio total del ciclo. Si un día ganas más de ese tope, el objetivo efectivo sube automáticamente a max_daily_profit / consistency_cap.',
  },
  flipping: {
    title: 'Flipping con Micro-Riesgo en Fondeada',
    body: 'Cuando la cuenta fondeada ya cumplió el objetivo de profit y consistencia pero le faltan días ganadores mínimos, reduce el tamaño de posición al micro-riesgo configurado hasta completar los días restantes.',
  },
};

interface MetricTooltipProps {
  metricKey?: keyof typeof METRIC_HELP;
  title?: string;
  body?: string;
  align?: 'left' | 'center' | 'right';
}

export const MetricTooltip: React.FC<MetricTooltipProps> = ({
  metricKey,
  title,
  body,
  align = 'center',
}) => {
  const [open, setOpen] = useState(false);
  const info = metricKey ? METRIC_HELP[metricKey] : { title: title ?? '', body: body ?? '' };

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
        aria-label={`Ayuda: ${info.title}`}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-500 transition-colors hover:text-emerald-400 focus:outline-none focus:text-emerald-400"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute top-full z-50 mt-2 w-64 rounded-lg border border-slate-700/90 bg-[#0F1623] p-3 text-left shadow-2xl shadow-black/80 ${alignClass}`}
        >
          <div className="mb-1 text-xs font-semibold text-emerald-300">{info.title}</div>
          <p className="text-[11px] leading-relaxed font-normal text-slate-300">{info.body}</p>
        </div>
      )}
    </span>
  );
};
