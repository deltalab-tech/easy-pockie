import type { AppState, InvestmentAsset } from '../types';
import { currencyInfo, numberSeparators } from './currencies';
import { todayISO } from './date';
import { getLanguage, localeFor, translate, type Language, type MessageKey } from './i18n';
import { assetOperations, operationLabelKey, summarizeAsset } from './investments';
import { csvField, csvNumber } from './stats';

/**
 * One row per operation, then one row per asset with its current value (or closing result) and return.
 * Kept apart from the entries file, which has other columns and can be imported back as a statement.
 */
export function investmentsToCsv(state: AppState, lang: Language = getLanguage(), today = todayISO()): string {
  const t = (key: MessageKey) => translate(lang, key);
  const accounts = new Map(state.accounts.map((account) => [account.id, account.name]));
  const names = new Map(state.assets.map((asset) => [asset.id, asset.name]));
  const main = state.settings.mainCurrency;
  const { decimal } = numberSeparators(localeFor(lang), state.settings.decimalSeparator ?? 'auto');
  const money = (value: number, currency: string) => csvNumber(value, decimal, currencyInfo(currency).decimals);
  /** Quantities and unit values keep up to 8 decimals, without trailing zeros. */
  const exact = (value: number) => csvNumber(value, decimal, 8).replace(/[.,]?0+$/, '');
  const percent = (value: number | null) => (value === null ? '' : csvNumber(value * 100, decimal));

  const detailsOf = (asset: InvestmentAsset) => {
    const items: Array<[MessageKey, string | undefined]> = [
      ['invest.manager', asset.manager],
      ['invest.benchmark', asset.benchmark],
      ['invest.expenseRatio', asset.expenseRatio ? exact(asset.expenseRatio) : undefined],
      ['invest.issuer', asset.issuer],
      ['invest.index', asset.index],
      ['invest.interestRate', asset.interestRate ? exact(asset.interestRate) : undefined],
      ['invest.underlying', asset.underlying],
      ['invest.right', asset.right?.toUpperCase()],
      ['invest.position', asset.position && t(asset.position === 'short' ? 'invest.positionShort' : 'invest.positionLong')],
      ['invest.strike', asset.strike ? exact(asset.strike) : undefined],
      ['invest.contractSize', asset.contractSize ? exact(asset.contractSize) : undefined],
      ['invest.strategy', asset.strategy],
    ];
    const details = items.flatMap(([label, value]) => (value ? [`${t(label)}: ${value}`] : []));
    const previous = asset.rolledFromId && names.get(asset.rolledFromId);
    if (previous) details.push(translate(lang, 'invest.rolledFrom', { name: previous }));
    return details.join(', ');
  };

  const header = [
    t('invest.date'),
    t('invest.operationKind'),
    t('invest.asset'),
    t('invest.kindLabel'),
    t('invest.symbol'),
    t('invest.exchange'),
    t('invest.identifier'),
    t('invest.maturity'),
    t('invest.account'),
    t('invest.quantity'),
    t('invest.unitPrice'),
    t('invest.total'),
    t('invest.fees'),
    t('invest.currency'),
    `${t('invest.total')} (${main})`,
    t('invest.csvCash'),
    t('invest.csvCashCurrency'),
    t('invest.grossResult'),
    t('invest.csvGrossReturn'),
    t('invest.netResult'),
    t('invest.csvNetReturn'),
    t('invest.details'),
    t('invest.csvNotes'),
  ];

  const rows: string[][] = [];
  const assets = [...state.assets].sort((a, b) => a.name.localeCompare(b.name) || a.createdAt - b.createdAt);
  for (const asset of assets) {
    const operations = assetOperations(state.operations, asset.id);
    const identity = [asset.name, t(`invest.kind.${asset.kind}`), asset.symbol ?? '', asset.exchange ?? '', asset.identifier ?? '', asset.maturity ?? ''];
    const details = detailsOf(asset);
    for (const operation of operations) {
      const proceeds = operation.kind === 'proceeds';
      rows.push([
        operation.date,
        t(proceeds && operation.proceedsKind ? `invest.proceeds.${operation.proceedsKind}` : operationLabelKey(operation.kind)),
        ...identity,
        accounts.get(operation.accountId) ?? '',
        proceeds ? '' : exact(operation.quantity),
        proceeds ? '' : exact(operation.unitPrice),
        money(operation.total, asset.currency),
        money(operation.fees, asset.currency),
        asset.currency,
        money(operation.total * operation.rate, main),
        money(operation.cashAmount, operation.cashCurrency),
        operation.cashCurrency,
        '',
        '',
        '',
        '',
        details,
        operation.notes ?? '',
      ]);
    }
    const summary = summarizeAsset(asset, operations, today);
    const result = asset.closing ?? summary;
    const held = !asset.closing;
    rows.push([
      asset.closing?.date ?? today,
      t(held ? 'invest.positionValue' : 'invest.closedResult'),
      ...identity,
      accounts.get(asset.accountId) ?? '',
      held ? exact(summary.quantity) : '',
      held && summary.price ? exact(summary.price.price) : '',
      held ? money(summary.value, asset.currency) : '',
      '',
      asset.currency,
      held ? money(summary.value * (asset.currency === main ? 1 : state.settings.rates[asset.currency] ?? 1), main) : '',
      '',
      '',
      money(result.grossProfit, asset.currency),
      percent(result.grossReturn),
      money(result.netProfit, asset.currency),
      percent(result.netReturn),
      details,
      asset.notes ?? '',
    ]);
  }
  return '\uFEFF' + [header, ...rows].map((row) => row.map(csvField).join(';')).join('\r\n');
}
