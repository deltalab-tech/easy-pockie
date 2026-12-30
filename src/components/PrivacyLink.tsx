import { useT } from '../lib/i18n';
import { useStore } from '../store';

/** The policy is a static page (public/privacy.html), in English and Portuguese. */
export function PrivacyLink() {
  const { state } = useStore();
  const t = useT();
  return (
    <a className="repo-link" href={`./privacy.html#${state.settings.language === 'pt' ? 'pt' : 'en'}`} target="_blank" rel="noreferrer">
      {t('more.privacyPolicy')}
    </a>
  );
}
