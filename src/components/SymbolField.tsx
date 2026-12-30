import { useEffect, useRef, useState } from 'react';
import { fetchLatestQuote, searchSymbols, type SymbolMatch } from '../lib/assetSearch';
import type { AssetDraft } from '../lib/assetDraft';
import { formatMoney } from '../lib/currencies';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';
import { SuggestInput } from './SuggestInput';

const SEARCH_DELAY_MS = 400;

type Quote = { symbol: string; name: string; loading: boolean; currency?: string; price?: number };

/** Searches Yahoo Finance while typing; picking a result shows its price, so the user can confirm it. */
export function SymbolField({ draft, onChange, currencyLocked, supported }: { draft: AssetDraft; onChange: (patch: Partial<AssetDraft>) => void; currencyLocked: boolean; supported: (code: string) => boolean }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SymbolMatch[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'empty' | 'failed'>('idle');
  const [quote, setQuote] = useState<Quote | null>(null);
  const autoNameRef = useRef('');
  const quoteRequest = useRef<AbortController | null>(null);

  useEffect(() => () => quoteRequest.current?.abort(), []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setMatches([]);
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    setStatus('loading');
    const timer = setTimeout(async () => {
      const found = await searchSymbols(query, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setMatches(found ?? []);
      setStatus(found === null ? 'failed' : found.length === 0 ? 'empty' : 'idle');
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const pick = async (symbol: string) => {
    const match = matches.find((item) => item.symbol === symbol);
    if (!match) return;
    const patch: Partial<AssetDraft> = { symbol };
    // A name typed by the user stays; one filled in by an earlier choice follows the new symbol.
    if (!draft.name.trim() || draft.name === autoNameRef.current) {
      patch.name = match.name.slice(0, 80);
      autoNameRef.current = patch.name;
    }
    if (match.exchange) patch.exchange = match.exchange;
    onChange(patch);
    setQuery('');
    quoteRequest.current?.abort();
    const controller = new AbortController();
    quoteRequest.current = controller;
    setQuote({ symbol, name: match.name, loading: true });
    const latest = await fetchLatestQuote(symbol, { signal: controller.signal });
    if (controller.signal.aborted) return;
    setQuote({ symbol, name: match.name, loading: false, ...latest });
    if (latest && !currencyLocked && supported(latest.currency)) onChange({ currency: latest.currency });
  };

  const confirmed = quote && quote.symbol === draft.symbol ? quote : null;
  const otherCurrency = confirmed?.currency && confirmed.currency !== draft.currency;
  return (
    <SuggestInput
      label={t('invest.symbol')}
      value={draft.symbol}
      wide
      filter={false}
      autoCapitalize="characters"
      placeholder={draft.kind === 'crypto' ? 'BTC-USD' : draft.kind === 'commodity' ? 'GC=F' : 'AAPL, PETR4.SA, SAP.DE'}
      onChange={(symbol) => {
        onChange({ symbol });
        // With automatic prices off, nothing is sent.
        setQuery(draft.autoPrice ? symbol : '');
      }}
      onPick={(symbol) => void pick(symbol)}
      suggestions={matches.map((item) => ({ value: item.symbol, label: `${item.symbol} · ${item.name}`, hint: [item.type, item.exchange].filter(Boolean).join(' · ') }))}
      status={status === 'loading' ? t('invest.symbolSearching') : status === 'empty' ? t('invest.symbolNone') : status === 'failed' ? t('invest.symbolFailed') : undefined}
    >
      {confirmed ? (
        <p className={`hint-banner ${otherCurrency ? 'warning' : ''}`} role="status">
          <Icon name={otherCurrency ? 'warning' : 'check'} size={16} />
          <span>
            <strong>{confirmed.name}</strong> ({confirmed.symbol})
            <br />
            {confirmed.loading
              ? t('invest.pricesLoading')
              : confirmed.price && confirmed.currency
                ? t('invest.symbolPrice', { price: formatMoney(confirmed.price, confirmed.currency) })
                : t('invest.symbolNoPrice')}
            {otherCurrency && ` ${t('invest.priceErrorCurrency', { name: confirmed.symbol, currency: draft.currency })}`}
          </span>
        </p>
      ) : (
        <small className="field-hint">{t(draft.autoPrice ? 'invest.symbolHint' : 'invest.symbolOffHint')}</small>
      )}
    </SuggestInput>
  );
}
