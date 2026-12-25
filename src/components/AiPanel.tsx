import { useMemo, useState } from 'react';
import type { AiFeature, AiProvider } from '../types';
import { useStore } from '../store';
import { useT } from '../lib/i18n';
import { formatMoney } from '../lib/currencies';
import { aiConfigProblem, aiErrorText, callAi, testAiConnection } from '../lib/ai';
import {
  accountMetrics,
  buildAccountReviewMessages,
  buildConsistencyMessages,
  detectLocalIssues,
  parseAiEvaluation,
  parseAiIssues,
  type AccountEvaluation,
  type Issue,
  type IssueSeverity,
} from '../lib/analysis';
import { Icon, type IconName } from './Icons';

type TestState = { status: 'idle' | 'testing' | 'ok' | 'error'; message: string };

type ConsistencyState = { loading: boolean; error: string; summary: string; issues: Issue[] };
type EvaluationState = { loading: boolean; error: string; result: AccountEvaluation | null };

const PROVIDER_OPTIONS: Array<{ value: AiProvider; titleKey: 'ai.providerOwn' | 'ai.providerGemini' | 'ai.providerFree'; descKey: 'ai.providerOwnDesc' | 'ai.providerGeminiDesc' | 'ai.providerFreeDesc'; icon: IconName }> = [
  { value: 'free', titleKey: 'ai.providerFree', descKey: 'ai.providerFreeDesc', icon: 'cloud' },
  { value: 'gemini', titleKey: 'ai.providerGemini', descKey: 'ai.providerGeminiDesc', icon: 'sparkles' },
  { value: 'own', titleKey: 'ai.providerOwn', descKey: 'ai.providerOwnDesc', icon: 'settings' },
];

const FEATURE_OPTIONS: Array<{ value: AiFeature; titleKey: 'ai.featureReceipt' | 'ai.featureConsistency' | 'ai.featureEvaluation'; descKey: 'ai.featureReceiptDesc' | 'ai.featureConsistencyDesc' | 'ai.featureEvaluationDesc'; icon: IconName }> = [
  { value: 'receipt', titleKey: 'ai.featureReceipt', descKey: 'ai.featureReceiptDesc', icon: 'camera' },
  { value: 'consistency', titleKey: 'ai.featureConsistency', descKey: 'ai.featureConsistencyDesc', icon: 'warning' },
  { value: 'evaluation', titleKey: 'ai.featureEvaluation', descKey: 'ai.featureEvaluationDesc', icon: 'chart' },
];

const SEVERITY_KEY = {
  error: 'issues.severityError',
  warning: 'issues.severityWarning',
  info: 'issues.severityInfo',
} as const satisfies Record<IssueSeverity, string>;

function IssueList({ issues }: { issues: Issue[] }) {
  const t = useT();
  if (issues.length === 0) return null;
  return (
    <div className="issue-list">
      {issues.map((issue) => (
        <article key={issue.id} className={`issue-card issue-${issue.severity}`}>
          <div className="issue-head">
            <span className={`badge issue-badge-${issue.severity}`}>{t(SEVERITY_KEY[issue.severity])}</span>
            <strong>{issue.title}</strong>
          </div>
          <p>{issue.detail}</p>
          {issue.suggestion && (
            <p className="issue-suggestion">
              <Icon name="sparkles" size={14} /> {issue.suggestion}
            </p>
          )}
          <small className="muted">{issue.source === 'ai' ? t('ai.sourceAi') : t('ai.sourceLocal')}</small>
        </article>
      ))}
    </div>
  );
}

export function AiPanel({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const { state } = store;
  const { settings, accounts, entries } = state;

  const [testState, setTestState] = useState<TestState>({ status: 'idle', message: '' });
  const [consistency, setConsistency] = useState<ConsistencyState | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluationState | null>(null);

  const configProblem = aiConfigProblem(settings);
  const localIssues = useMemo(() => detectLocalIssues(state), [state]);
  const metrics = useMemo(() => accountMetrics(state), [state]);

  const featureEnabled = (feature: AiFeature) => settings.aiFeatures[feature] === true;
  const setFeature = (feature: AiFeature, enabled: boolean) => {
    store.updateSettings({ aiFeatures: { ...settings.aiFeatures, [feature]: enabled } });
  };

  const handleTest = async () => {
    setTestState({ status: 'testing', message: t('ai.testing') });
    const result = await testAiConnection(settings);
    if (result.ok) {
      const message = t('ai.testOk');
      setTestState({ status: 'ok', message });
      notify(message);
    } else {
      const message = result.error ?? t('ai.testFail');
      setTestState({ status: 'error', message });
      notify(message);
    }
  };

  const handleConsistency = async () => {
    if (!featureEnabled('consistency')) return;
    setConsistency({ loading: true, error: '', summary: '', issues: [] });
    try {
      const response = await callAi(settings, buildConsistencyMessages(state, localIssues));
      const parsed = parseAiIssues(response);
      if (!parsed) {
        setConsistency({ loading: false, error: t('ai.parseError'), summary: '', issues: [] });
        return;
      }
      setConsistency({ loading: false, error: '', summary: parsed.summary, issues: parsed.issues });
      notify(t('ai.consistencyDone', { count: parsed.issues.length }));
    } catch (error) {
      setConsistency({ loading: false, error: aiErrorText(error), summary: '', issues: [] });
    }
  };

  const handleEvaluation = async () => {
    if (!featureEnabled('evaluation')) return;
    setEvaluation({ loading: true, error: '', result: null });
    try {
      const response = await callAi(settings, buildAccountReviewMessages(state, metrics));
      const parsed = parseAiEvaluation(response);
      if (!parsed) {
        setEvaluation({ loading: false, error: t('ai.parseError'), result: null });
        return;
      }
      setEvaluation({ loading: false, error: '', result: parsed });
      notify(t('ai.evaluationDone'));
    } catch (error) {
      setEvaluation({ loading: false, error: aiErrorText(error), result: null });
    }
  };

  const canRunConsistency = featureEnabled('consistency') && !configProblem && (entries.length > 0 || accounts.length > 0);
  const canRunEvaluation = featureEnabled('evaluation') && !configProblem && metrics.accounts.length > 0;
  const savingsLabel = metrics.savingsRate === null ? t('ai.notAvailable') : `${metrics.savingsRate.toFixed(1)}%`;

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>{t('ai.title')}</h2>
        </div>
        <p className="hint-line">{t('ai.intro')}</p>
        <div className="hint-banner">
          <Icon name="info" size={16} />
          <span>{t('ai.privacy')}</span>
        </div>

        <div className="subsection">
          <span className="subsection-title">{t('ai.providerTitle')}</span>
          <div className="provider-options" role="radiogroup" aria-label={t('ai.providerTitle')}>
            {PROVIDER_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={settings.aiProvider === option.value}
                className={`provider-option ${settings.aiProvider === option.value ? 'active' : ''}`}
                onClick={() => store.updateSettings({ aiProvider: option.value })}
              >
                <span className="provider-icon">
                  <Icon name={option.icon} size={20} />
                </span>
                <span className="provider-text">
                  <strong>{t(option.titleKey)}</strong>
                  <small>{t(option.descKey)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="subsection">
          <span className="subsection-title">{t('ai.providerConfigTitle')}</span>
          {settings.aiProvider === 'own' && (
            <>
              <label className="labeled-input">
                <span>{t('ai.ownBaseUrl')}</span>
                <input
                  className="text-input"
                  value={settings.aiOwnBaseUrl}
                  onChange={(event) => store.updateSettings({ aiOwnBaseUrl: event.target.value })}
                  placeholder="https://api.openai.com/v1"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="labeled-input">
                <span>{t('ai.ownApiKey')}</span>
                <input
                  className="text-input"
                  type="password"
                  value={settings.aiOwnApiKey}
                  onChange={(event) => store.updateSettings({ aiOwnApiKey: event.target.value })}
                  placeholder={t('ai.ownApiKeyPlaceholder')}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="labeled-input">
                <span>{t('ai.ownModel')}</span>
                <input
                  className="text-input"
                  value={settings.aiOwnModel}
                  onChange={(event) => store.updateSettings({ aiOwnModel: event.target.value })}
                  placeholder="gpt-4o-mini"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <p className="hint-line">{t('ai.ownHint')}</p>
            </>
          )}
          {settings.aiProvider === 'gemini' && (
            <>
              <label className="labeled-input">
                <span>{t('ai.geminiApiKey')}</span>
                <input
                  className="text-input"
                  type="password"
                  value={settings.aiGeminiApiKey}
                  onChange={(event) => store.updateSettings({ aiGeminiApiKey: event.target.value })}
                  placeholder="AIza..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="labeled-input">
                <span>{t('ai.geminiModel')}</span>
                <input
                  className="text-input"
                  value={settings.aiGeminiModel}
                  onChange={(event) => store.updateSettings({ aiGeminiModel: event.target.value })}
                  placeholder="gemini-2.0-flash"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <p className="hint-line">{t('ai.geminiHint')}</p>
              <p className="hint-line">
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                  {t('ai.geminiKeyLink')}
                </a>
              </p>
            </>
          )}
          {settings.aiProvider === 'free' && (
            <p className="hint-line">{t('ai.freeHint')}</p>
          )}
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('ai.secretBackupHint')}
          </p>
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('ai.configPersistHint')}
          </p>
          {configProblem && (
            <div className="hint-banner warning">
              <Icon name="warning" size={16} />
              <span>{configProblem}</span>
            </div>
          )}
          <div className="data-actions">
            <button type="button" className="btn btn-primary" disabled={Boolean(configProblem) || testState.status === 'testing'} onClick={handleTest}>
              <Icon name="sparkles" size={18} /> {testState.status === 'testing' ? t('ai.testing') : t('ai.test')}
            </button>
          </div>
          {testState.status !== 'idle' && (
            <p className={`test-result ${testState.status === 'ok' ? 'ok' : testState.status === 'error' ? 'error' : ''}`} role="status">
              <Icon name={testState.status === 'ok' ? 'check' : testState.status === 'error' ? 'warning' : 'info'} size={16} />{' '}
              {testState.message}
            </p>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('ai.featuresTitle')}</h2>
        </div>
        <p className="hint-line">{t('ai.featuresIntro')}</p>
        <div className="feature-toggles">
          {FEATURE_OPTIONS.map((feature) => (
            <div key={feature.value} className="feature-toggle">
              <label className="toggle-row">
                <span className="feature-label">
                  <Icon name={feature.icon} size={18} />
                  <span>
                    <strong>{t(feature.titleKey)}</strong>
                    <small>{t(feature.descKey)}</small>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={featureEnabled(feature.value)}
                  onChange={(event) => setFeature(feature.value, event.target.checked)}
                />
              </label>
              {feature.value === 'receipt' && featureEnabled('receipt') && settings.aiProvider === 'free' && (
                <p className="hint-line warning-text">
                  <Icon name="warning" size={14} /> {t('ai.receiptFreeWarning')}
                </p>
              )}
            </div>
          ))}
        </div>
        <p className="hint-line">
          <Icon name="info" size={14} /> {t('ai.featuresHint')}
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('issues.title')}</h2>
          <span className="badge">{localIssues.length}</span>
        </div>
        <p className="hint-line">{t('issues.intro')}</p>
        {localIssues.length === 0 ? (
          <div className="hint-banner">
            <Icon name="check" size={16} />
            <span>{t('issues.noneLocal')}</span>
          </div>
        ) : (
          <IssueList issues={localIssues.slice(0, 20)} />
        )}
        {localIssues.length > 20 && (
          <p className="hint-line">{t('issues.moreCount', { count: localIssues.length - 20 })}</p>
        )}
        {!featureEnabled('consistency') && (
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('issues.aiToggleOff')}
          </p>
        )}
        {featureEnabled('consistency') && configProblem && (
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('issues.aiConfigMissing')}
          </p>
        )}
        <div className="data-actions">
          <button type="button" className="btn btn-primary" disabled={!canRunConsistency || Boolean(consistency?.loading)} onClick={handleConsistency}>
            <Icon name="sparkles" size={18} /> {consistency?.loading ? t('ai.analyzing') : t('issues.aiAnalyze')}
          </button>
        </div>
        {consistency?.error && (
          <p className="form-error" role="alert">
            <Icon name="warning" size={16} /> {consistency.error}
          </p>
        )}
        {consistency && !consistency.loading && !consistency.error && (
          <div className="ai-result">
            <span className="subsection-title">{t('issues.aiResultTitle')}</span>
            {consistency.summary && <p className="ai-summary">{consistency.summary}</p>}
            {consistency.issues.length === 0 ? (
              <p className="hint-line">
                <Icon name="check" size={14} /> {t('issues.aiNone')}
              </p>
            ) : (
              <IssueList issues={consistency.issues} />
            )}
            <small className="muted">{t('ai.disclaimer')}</small>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('ai.evaluationTitle')}</h2>
        </div>
        <p className="hint-line">{t('ai.evaluationIntro')}</p>
        <div className="metric-grid">
          <div className="metric-card">
            <small>{t('more.totalBalance', { currency: settings.mainCurrency })}</small>
            <strong>{formatMoney(metrics.totalBalanceMain, settings.mainCurrency)}</strong>
          </div>
          <div className="metric-card">
            <small>{t('ai.accountsEvaluated')}</small>
            <strong>{metrics.accounts.length}</strong>
          </div>
          <div className="metric-card">
            <small>{t('ai.savingsRate')}</small>
            <strong>{savingsLabel}</strong>
          </div>
          <div className="metric-card">
            <small>{t('ai.budgetsSummary', { total: metrics.budgetCount, over: metrics.budgetOverCount })}</small>
            <strong>{metrics.budgetOverCount > 0 ? t('ai.budgetsOver', { count: metrics.budgetOverCount }) : t('ai.budgetsOk')}</strong>
          </div>
        </div>
        {metrics.accounts.length === 0 && (
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('ai.evaluationNoAccounts')}
          </p>
        )}
        {metrics.accounts.length > 0 && !featureEnabled('evaluation') && (
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('ai.evaluationToggleOff')}
          </p>
        )}
        {metrics.accounts.length > 0 && featureEnabled('evaluation') && configProblem && (
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('ai.evaluationConfigMissing')}
          </p>
        )}
        <div className="data-actions">
          <button type="button" className="btn btn-primary" disabled={!canRunEvaluation || Boolean(evaluation?.loading)} onClick={handleEvaluation}>
            <Icon name="sparkles" size={18} /> {evaluation?.loading ? t('ai.analyzing') : t('ai.evaluationRun')}
          </button>
        </div>
        {evaluation?.error && (
          <p className="form-error" role="alert">
            <Icon name="warning" size={16} /> {evaluation.error}
          </p>
        )}
        {evaluation && !evaluation.loading && !evaluation.error && evaluation.result && (
          <div className="ai-result">
            {evaluation.result.score !== null && (
              <div className="score-row">
                <span className="score-badge">{evaluation.result.score}</span>
                <span>
                  <strong>{t('ai.scoreTitle')}</strong>
                  <small>{t('ai.scoreScale')}</small>
                </span>
              </div>
            )}
            {evaluation.result.summary && <p className="ai-summary">{evaluation.result.summary}</p>}
            {evaluation.result.strengths.length > 0 && (
              <div className="result-block">
                <strong>{t('ai.strengths')}</strong>
                <ul>
                  {evaluation.result.strengths.map((item, index) => (
                    <li key={`s-${index}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {evaluation.result.risks.length > 0 && (
              <div className="result-block">
                <strong>{t('ai.risks')}</strong>
                <ul>
                  {evaluation.result.risks.map((item, index) => (
                    <li key={`r-${index}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {evaluation.result.recommendations.length > 0 && (
              <div className="result-block">
                <strong>{t('ai.recommendations')}</strong>
                <ul>
                  {evaluation.result.recommendations.map((item, index) => (
                    <li key={`rec-${index}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            <small className="muted">{t('ai.disclaimer')}</small>
          </div>
        )}
      </section>
    </>
  );
}
