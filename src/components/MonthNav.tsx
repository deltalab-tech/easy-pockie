import { addMonthsToKey, currentMonthKey, monthLabel } from '../lib/date';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';

export function MonthNav({
  monthKey,
  onChange,
  compact = false,
}: {
  monthKey: string;
  onChange: (next: string) => void;
  compact?: boolean;
}) {
  const t = useT();
  const current = currentMonthKey();
  const label = monthLabel(monthKey);
  const capitalized = label.charAt(0).toUpperCase() + label.slice(1);

  return (
    <div className={`month-nav ${compact ? 'compact' : ''}`}>
      <button type="button" className="icon-btn" onClick={() => onChange(addMonthsToKey(monthKey, -1))} aria-label={t('month.prev')}>
        <Icon name="left" size={20} />
      </button>
      <button type="button" className="month-label" onClick={() => onChange(current)} title={t('month.backToCurrent')}>
        {capitalized}
        {monthKey !== current && <span className="today-dot" aria-hidden="true" />}
      </button>
      <button type="button" className="icon-btn" onClick={() => onChange(addMonthsToKey(monthKey, 1))} aria-label={t('month.next')}>
        <Icon name="right" size={20} />
      </button>
    </div>
  );
}
