// Chart.js setup themed from CSS custom properties (light/dark aware).
import {
  Chart, BarController, LineController, ScatterController, BarElement, LineElement, PointElement,
  CategoryScale, LinearScale, Tooltip, Legend, Filler,
} from 'chart.js';

Chart.register(BarController, LineController, ScatterController, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function theme() {
  return {
    s1: cssVar('--series-1'), s2: cssVar('--series-2'), s3: cssVar('--series-3'),
    text: cssVar('--text-primary'), muted: cssVar('--text-secondary'),
    grid: cssVar('--grid'), axis: cssVar('--axis'), surface: cssVar('--surface-1'), surface2: cssVar('--surface-2'),
  };
}

export function alpha(hex, a) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Create a chart with house defaults: recessive grid, hairline axes, hover tooltips. */
export function makeChart(canvas, config) {
  const t = theme();
  Chart.defaults.font.family = '"Nunito Variable", system-ui, -apple-system, "Segoe UI", sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = t.muted;
  const axis = (extra = {}) => ({
    grid: { color: t.grid, lineWidth: 1, drawTicks: false },
    border: { color: t.axis, width: 1 },
    ticks: { color: t.muted, padding: 6 },
    ...extra,
  });
  const base = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false, labels: { color: t.muted, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, boxHeight: 10, padding: 14 } },
      tooltip: {
        backgroundColor: t.surface2, titleColor: t.text, bodyColor: t.text, borderColor: t.axis, borderWidth: 1,
        padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
      },
    },
    scales: {
      x: axis({ grid: { display: false }, ...(config.options?.scales?.x || {}) }),
      y: axis({ beginAtZero: true, ...(config.options?.scales?.y || {}) }),
    },
  };
  const options = deepMerge(base, { ...(config.options || {}), scales: undefined });
  options.scales = base.scales;
  return new Chart(canvas, { ...config, options });
}

function deepMerge(a, b) {
  if (!b) return a;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === undefined) continue;
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
  }
  return out;
}

/** Standard bar dataset style: ≤24px thick, 4px rounded data-end, square at baseline. */
export const barStyle = (color) => ({
  backgroundColor: color, hoverBackgroundColor: color, maxBarThickness: 24, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'start',
});
export const lineStyle = (color) => ({
  borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, tension: 0.25, borderCapStyle: 'round', borderJoinStyle: 'round',
});
