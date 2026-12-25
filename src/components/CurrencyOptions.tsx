import { CURRENCIES, currencyName, type CurrencyInfo } from '../lib/currencies';
import { useT } from '../lib/i18n';

const FIAT = CURRENCIES.filter((item) => !item.crypto);
const CRYPTO = CURRENCIES.filter((item) => item.crypto);

function renderOption(item: CurrencyInfo) {
  return (
    <option key={item.code} value={item.code}>
      {item.code} — {currencyName(item.code)} ({item.symbol})
    </option>
  );
}

export function CurrencyOptions() {
  const t = useT();
  return (
    <>
      <optgroup label={t('currency.fiat')}>{FIAT.map(renderOption)}</optgroup>
      <optgroup label={t('currency.crypto')}>{CRYPTO.map(renderOption)}</optgroup>
    </>
  );
}
