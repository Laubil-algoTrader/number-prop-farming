import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const AssumptionsDisclaimer: React.FC = () => {
  return (
    <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs text-slate-300">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="space-y-1">
          <div className="font-semibold text-amber-200">
            Supuestos del Modelo Monte Carlo y Advertencia de Compliance
          </div>
          <p className="leading-relaxed text-slate-400">
            Las simulaciones asumen <strong className="text-slate-300">estacionariedad del edge</strong>{' '}
            (la distribución de retornos configurada o el histórico remuestreado se mantienen
            estadísticamente estables durante los 252 días hábiles), ejecución consistente y ausencia
            de cisnes negros de liquidez/gaps extremos que salten el stop-loss más allá del slippage
            modelado. Además, muchas prop firms aplican{' '}
            <strong className="text-slate-300">reglas blandas y criterios discrecionales de compliance</strong>{' '}
            (prohibición de &quot;gambling&quot; o arriesgar &gt;2–3% por trade en evaluación,
            hedging entre cuentas, copy trading no autorizado, martingala, news trading o DCA
            agresivo) que pueden resultar en denegación de retiros aunque no se viole el Drawdown
            matemático. Usá el slider de <em>Haircut</em> y la <em>Autocorrelación Markov</em> para
            proyectar márgenes de seguridad conservadores.
          </p>
        </div>
      </div>
    </div>
  );
};
