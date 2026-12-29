import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // On the first visit the language is downloaded before the service worker takes over; ask again so it is kept offline.
  if (!navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        for (const { name } of performance.getEntriesByType('resource')) {
          if (/\/messages\.\w{2}-/.test(name)) void fetch(name).catch(() => undefined);
        }
      },
      { once: true },
    );
  }
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker.register(swUrl).catch(() => undefined);
  });
}

// After a new release, a tab still running the old one may ask for a screen that no longer exists.
window.addEventListener('vite:preloadError', (event) => {
  // A missing language is explained on screen instead.
  if (/\/messages\./.test(event.payload.message)) return;
  const key = 'easy-pockie.reloaded';
  if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 60_000) return;
  sessionStorage.setItem(key, String(Date.now()));
  window.location.reload();
});
