import { formatMoney } from '../lib/currencies';
import { useT } from '../lib/i18n';

export interface DonutDatum {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  data,
  size = 200,
  thickness = 26,
  centerTop,
  centerValue,
}: {
  data: DonutDatum[];
  size?: number;
  thickness?: number;
  centerTop?: string;
  centerValue?: string;
}) {
  const t = useT();
  const positive = data.filter((item) => item.value > 0);
  const total = positive.reduce((sum, item) => sum + item.value, 0);
  const radius = 50 - thickness / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-wrap" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={t('chart.donutAria')}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--chart-track)" strokeWidth={thickness} />
        {total > 0 &&
          positive.map((item) => {
            const length = (item.value / total) * circumference;
            const dash = `${Math.max(length - 0.6, 0)} ${circumference - Math.max(length - 0.6, 0)}`;
            const circle = (
              <circle
                key={item.key}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={thickness}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="round"
                transform="rotate(-90 50 50)"
              />
            );
            offset += length;
            return circle;
          })}
      </svg>
      {(centerValue || centerTop) && (
        <div className="donut-center">
          {centerTop && <span className="donut-center-top">{centerTop}</span>}
          {centerValue && <strong className="donut-center-value">{centerValue}</strong>}
        </div>
      )}
    </div>
  );
}

export interface BarsDatum {
  label: string;
  income: number;
  expense: number;
}

export function BarsChart({ data, currency }: { data: BarsDatum[]; currency: string }) {
  const t = useT();
  const width = 340;
  const height = 190;
  const padding = { top: 14, right: 8, bottom: 26, left: 8 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...data.flatMap((item) => [item.income, item.expense]));
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.min(18, groupW * 0.28);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label={t('chart.barsAria')}>
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <line
          key={ratio}
          x1={padding.left}
          x2={width - padding.right}
          y1={padding.top + plotH * (1 - ratio)}
          y2={padding.top + plotH * (1 - ratio)}
          stroke="var(--chart-grid)"
          strokeDasharray="3 4"
        />
      ))}
      <line x1={padding.left} x2={width - padding.right} y1={padding.top + plotH} y2={padding.top + plotH} stroke="var(--chart-grid)" />
      {data.map((item, index) => {
        const groupX = padding.left + index * groupW + groupW / 2;
        const incomeH = (item.income / maxValue) * plotH;
        const expenseH = (item.expense / maxValue) * plotH;
        return (
          <g key={item.label}>
            <rect
              x={groupX - barW - 2}
              y={padding.top + plotH - incomeH}
              width={barW}
              height={Math.max(incomeH, item.income > 0 ? 2 : 0)}
              rx={4}
              fill="var(--income)"
            >
              <title>{t('chart.barsIncomeTitle', { label: item.label, amount: formatMoney(item.income, currency) })}</title>
            </rect>
            <rect
              x={groupX + 2}
              y={padding.top + plotH - expenseH}
              width={barW}
              height={Math.max(expenseH, item.expense > 0 ? 2 : 0)}
              rx={4}
              fill="var(--expense)"
            >
              <title>{t('chart.barsExpenseTitle', { label: item.label, amount: formatMoney(item.expense, currency) })}</title>
            </rect>
            <text x={groupX} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--text-soft)">
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface LineDatum {
  label: string;
  value: number;
}

/** Values are money in `currency`, unless `format` says otherwise. */
export function LineChart({ data, currency, format }: { data: LineDatum[]; currency: string; format?: (value: number) => string }) {
  const t = useT();
  const text = (value: number, compact = false) => (format ? format(value) : formatMoney(value, currency, { compact }));
  const width = 340;
  const height = 170;
  const padding = { top: 16, right: 14, bottom: 26, left: 14 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const values = data.map((item) => item.value);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const span = rawMax - rawMin || 1;
  const min = rawMin - span * 0.08;
  const max = rawMax + span * 0.08;
  const yOf = (value: number) => padding.top + plotH * (1 - (value - min) / (max - min));
  const xOf = (index: number) => (data.length <= 1 ? padding.left + plotW / 2 : padding.left + (index / (data.length - 1)) * plotW);
  const points = data.map((item, index) => [xOf(index), yOf(item.value)] as const);
  const linePath = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const baseline = yOf(0);
  const areaPath = points.length > 0 ? `${linePath} L${points[points.length - 1][0].toFixed(1)} ${baseline.toFixed(1)} L${points[0][0].toFixed(1)} ${baseline.toFixed(1)} Z` : '';
  const last = values[values.length - 1] ?? 0;
  // Evenly spaced labels, counted from the last point so it always has one.
  const labelStep = Math.max(1, Math.ceil(data.length / 6));
  const hasLabel = (index: number) => (data.length - 1 - index) % labelStep === 0;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label={t('chart.lineAria')}>
      <defs>
        <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <line x1={padding.left} x2={width - padding.right} y1={baseline} y2={baseline} stroke="var(--chart-grid)" strokeDasharray="3 4" />
      {areaPath && <path d={areaPath} fill="url(#balanceFill)" />}
      {linePath && <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
      {points.map(([x, y], index) => (
        <g key={data[index].label}>
          <circle cx={x} cy={y} r="3.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
          <circle cx={x} cy={y} r="12" fill="transparent">
            <title>{`${data[index].label}: ${text(data[index].value)}`}</title>
          </circle>
          {hasLabel(index) && (
            <text
              x={data.length === 1 ? x : index === 0 ? 0 : index === data.length - 1 ? width : x}
              y={height - 8}
              textAnchor={data.length === 1 ? 'middle' : index === 0 ? 'start' : index === data.length - 1 ? 'end' : 'middle'}
              fontSize="11"
              fill="var(--text-soft)"
            >
              {data[index].label}
            </text>
          )}
        </g>
      ))}
      <text x={width - padding.right} y={padding.top - 2} textAnchor="end" fontSize="11" fontWeight="600" fill={last >= 0 ? 'var(--income)' : 'var(--expense)'}>
        {text(last, true)}
      </text>
    </svg>
  );
}
