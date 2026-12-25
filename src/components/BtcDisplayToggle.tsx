import { useStore } from '../store';
import { useT } from '../lib/i18n';

export function BtcDisplayToggle() {
  const { state, updateSettings } = useStore();
  const t = useT();
  if (state.settings.mainCurrency !== 'BTC') return null;
  const inSats = state.settings.btcInSats;
  return (
    <div className="btc-toggle" role="group" aria-label={t('btcToggle.aria')}>
      <button type="button" className={!inSats ? 'active' : ''} aria-pressed={!inSats} onClick={() => updateSettings({ btcInSats: false })}>
        {t('btcToggle.bitcoin')}
      </button>
      <button type="button" className={inSats ? 'active' : ''} aria-pressed={inSats} onClick={() => updateSettings({ btcInSats: true })}>
        {t('btcToggle.sats')}
      </button>
    </div>
  );
}
