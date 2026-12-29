import { useEffect, useState } from 'react';
import { todayISO } from '../lib/date';
import { resolveDatedRates } from '../lib/rates';
import { useStore } from '../store';

/** Exchange rates of a date: the saved ones for today, historical ones for the past. */
export function useDatedRates(open: boolean, date: string, codes: string[]): { rates: Record<string, number>; loading: boolean; stale: boolean } {
  const { settings } = useStore().state;
  const { rates, mainCurrency } = settings;
  const foreign = [...new Set(codes)].filter((code) => code && code !== mainCurrency).join(',');
  const [dated, setDated] = useState({ rates, loading: false, stale: false });

  useEffect(() => {
    if (!open || !foreign || !date || date >= todayISO()) {
      setDated({ rates, loading: false, stale: false });
      return;
    }
    let cancelled = false;
    setDated({ rates, loading: true, stale: false });
    resolveDatedRates(date, mainCurrency, rates, foreign.split(','))
      .then((result) => !cancelled && setDated({ rates: result.rates, loading: false, stale: result.stale }))
      .catch(() => !cancelled && setDated({ rates, loading: false, stale: true }));
    return () => {
      cancelled = true;
    };
  }, [open, date, foreign, mainCurrency, rates]);

  return dated;
}
