export function formatUsd(value: number, showSign = false, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : showSign && value > 0 ? '+' : '';
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatUsdCompact(value: number, showSign = false): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : showSign && value > 0 ? '+' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
  if (abs >= 1_000) return `${sign}$${(abs / 1000).toFixed(2)}k`;
  return `${sign}$${Math.round(abs)}`;
}

export function formatPct(value: number, decimals = 1, showSign = false): string {
  if (!Number.isFinite(value)) return '—';
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

export function formatRatio(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}x`;
}

export function formatR(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}R`;
}

export function formatCostPerDd(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `$${value.toFixed(3)}`;
}

export function getSemanticValueClass(value: number, goodThreshold = 0): string {
  if (value > goodThreshold) return 'text-emerald-400';
  if (value < 0) return 'text-rose-400';
  return 'text-amber-400';
}

export function getRiskSemanticClass(pct: number, warnAt = 15, dangerAt = 35): string {
  if (pct <= warnAt) return 'text-emerald-400';
  if (pct <= dangerAt) return 'text-amber-400';
  return 'text-rose-400';
}
