import type { Entry } from '../types';
import { useT } from '../lib/i18n';
import { AccountsAnalysisScreen } from './AccountsAnalysisScreen';
import { ChartsScreen } from './ChartsScreen';
import { CashflowScreen } from './CashflowScreen';
import { SectionTabs } from '../components/SectionTabs';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';

export type AnalysisSection = 'charts' | 'cashflow' | 'accounts';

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

      <SectionTabs
        ariaLabel={t('analysis.sectionsAria')}
        active={section}
        onSelect={onChangeSection}
        tabs={[
          { id: 'charts', label: t('charts.title'), icon: 'chart' },
          { id: 'cashflow', label: t('cashflow.title'), icon: 'lineChart' },
          { id: 'accounts', label: t('more.accounts'), icon: 'wallet' },
        ]}
      />

      {section === 'charts' && <ChartsScreen embedded monthKey={monthKey} setMonthKey={setMonthKey} />}
      {section === 'cashflow' && <CashflowScreen embedded onEditEntry={onEditEntry} notify={notify} />}
      {section === 'accounts' && <AccountsAnalysisScreen monthKey={monthKey} setMonthKey={setMonthKey} />}
    </div>
  );
}
