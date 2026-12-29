import { useT } from '../lib/i18n';
import { SectionTabs } from './SectionTabs';

export type OverviewSection = 'dashboard' | 'budgets' | 'recurring';

export function OverviewTabs({ active, onSelect }: { active: OverviewSection; onSelect: (section: OverviewSection) => void }) {
  const t = useT();
  return (
    <SectionTabs
      ariaLabel={t('overview.sectionsAria')}
      active={active}
      onSelect={onSelect}
      tabs={[
        { id: 'dashboard', label: t('nav.dashboard'), icon: 'home' },
        { id: 'budgets', label: t('planning.budgets'), icon: 'target' },
        { id: 'recurring', label: t('planning.recurring'), icon: 'repeat' },
      ]}
    />
  );
}
