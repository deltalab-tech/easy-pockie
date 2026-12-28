import { createContext, useContext, type ReactNode } from 'react';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';

interface ValuesVisibilityValue {
  hidden: boolean;
  toggle: () => void;
}

const ValuesVisibilityContext = createContext<ValuesVisibilityValue>({ hidden: false, toggle: () => undefined });

export function ValuesVisibilityProvider({
  hidden,
  toggle,
  children,
}: {
  hidden: boolean;
  toggle: () => void;
  children: ReactNode;
}) {
  return <ValuesVisibilityContext.Provider value={{ hidden, toggle }}>{children}</ValuesVisibilityContext.Provider>;
}

export function ValuesVisibilityButton() {
  const { hidden, toggle } = useValuesVisibility();
  const t = useT();
  const label = hidden ? t('dashboard.showValues') : t('dashboard.hideValues');
  return (
    <button type="button" className="icon-btn" onClick={toggle} aria-label={label} title={label} aria-pressed={hidden}>
      <Icon name={hidden ? 'eyeOff' : 'eye'} size={22} />
    </button>
  );
}

function useValuesVisibility(): ValuesVisibilityValue {
  return useContext(ValuesVisibilityContext);
}
