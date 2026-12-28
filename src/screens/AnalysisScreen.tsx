import type { Entry } from '../types';
import { useT } from '../lib/i18n';
import { ChartsScreen } from './ChartsScreen';
import { CashflowScreen } from './CashflowScreen';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';
import { Icon } from '../components/Icons';

export type AnalysisSection = 'charts' | 'cashflow';

export function AnalysisScreen({
  section,
  onChangeSection,
  monthKey,
  setMonthKey,
  onEditEntry,
  notify,
}: {
  section: AnalysisSection;
  onChangeSection: (section: AnalysisSection) => void;
  monthKey: string;
  setMonthKey: (month: string) => void;
  onEditEntry: (entry: Entry) => void;
  notify: (message: string) => void;
}) {
  const t = useT();
  return (
    <div className="screen analysis-screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">{t('charts.eyebrow')}</small>
          <h1>{t('nav.charts')}</h1>
        </div>
        <ValuesVisibilityButton />
      </header>

      <div className="section-tabs-wrap">
        <div className="segmented section-tabs" role="tablist" aria-label={t('analysis.sectionsAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'charts'}
            className={section === 'charts' ? 'active' : ''}
            onClick={() => onChangeSection('charts')}
          >
            <Icon name="chart" size={18} /> {t('charts.title')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'cashflow'}
            className={section === 'cashflow' ? 'active' : ''}
            onClick={() => onChangeSection('cashflow')}
          >
            <Icon name="lineChart" size={18} /> {t('cashflow.title')}
          </button>
        </div>
      </div>

      {section === 'charts' ? (
        <ChartsScreen embedded monthKey={monthKey} setMonthKey={setMonthKey} />
      ) : (
        <CashflowScreen embedded onEditEntry={onEditEntry} notify={notify} />
      )}
    </div>
  );
}
