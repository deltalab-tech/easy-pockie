import { LANGUAGES, loadLanguage } from './lib/i18n';

await Promise.all(LANGUAGES.map(loadLanguage));
