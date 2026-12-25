import { useState } from 'react';
import { detectMainCurrency, useStore } from '../store';
import { currencyName, formatMoney } from '../lib/currencies';
import { LANGUAGE_OPTIONS, useT, type Language } from '../lib/i18n';
import { Icon } from '../components/Icons';
import { CurrencyOptions } from '../components/CurrencyOptions';

export function Onboarding() {
  const store = useStore();
  const t = useT();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(() => detectMainCurrency());
  const [sample, setSample] = useState(true);
  const language = store.state.settings.language;
  const creatingUser = store.canCancelOnboarding;

  return (
    <main className="onboarding">
      <div className="onboarding-hero">
        <img src="./icons/icon-192.png" alt="" width={88} height={88} className="onboarding-logo" />
        {creatingUser && (
          <span className="onboarding-badge">
            <Icon name="plus" size={14} /> {t('onboarding.newUserTag')}
          </span>
        )}
        <h1>Easy Pockie</h1>
        <p>{creatingUser ? t('onboarding.newUserTagline') : t('onboarding.tagline')}</p>
      </div>

      <div className="onboarding-card">
        <label className="labeled-input">
          <span>{t('onboarding.language')}</span>
          <select
            className="text-input"
            value={language}
            onChange={(event) => store.updateSettings({ language: event.target.value as Language })}
          >
            {LANGUAGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="labeled-input">
          <span>{t('onboarding.nameLabel')}</span>
          <input className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('onboarding.namePlaceholder')} maxLength={40} />
        </label>

        <label className="labeled-input">
          <span>{t('onboarding.mainCurrency')}</span>
          <select className="text-input" value={currency} onChange={(event) => setCurrency(event.target.value)}>
            <CurrencyOptions />
          </select>
        </label>

        <div className="labeled-input" role="group" aria-labelledby="onboarding-start-label">
          <span id="onboarding-start-label">{t('onboarding.chooseStart')}</span>
          <div className="onboarding-choice">
            <button type="button" className={`choice-card ${!sample ? 'selected' : ''}`} onClick={() => setSample(false)} aria-pressed={!sample}>
              <span className="choice-icon">
                <Icon name="wallet" size={22} />
              </span>
              <span>
                <strong>{t('onboarding.emptyTitle')}</strong>
                <small>{t('onboarding.emptyDesc', { amount: formatMoney(0, currency) })}</small>
              </span>
            </button>
            <button type="button" className={`choice-card ${sample ? 'selected' : ''}`} onClick={() => setSample(true)} aria-pressed={sample}>
              <span className="choice-icon">
                <Icon name="sparkles" size={22} />
              </span>
              <span>
                <strong>{t('onboarding.sampleTitle')}</strong>
                <small>{t('onboarding.sampleDesc', { currency: currencyName(currency).toLowerCase() })}</small>
              </span>
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block btn-large"
          onClick={() => store.completeOnboarding({ userName: name, mainCurrency: currency, sample, language })}
        >
          {creatingUser ? t('onboarding.createUser') : t('onboarding.start')}
        </button>

        {creatingUser && (
          <button type="button" className="btn btn-ghost btn-block" onClick={() => store.cancelOnboarding()}>
            <Icon name="close" size={18} /> {t('onboarding.cancel')}
          </button>
        )}

        <p className="privacy-note">
          <Icon name="info" size={15} /> {t('onboarding.privacy')}
        </p>
      </div>
    </main>
  );
}
