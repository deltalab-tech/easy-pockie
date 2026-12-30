import { Component, type ReactNode } from 'react';
import { downloadText } from '../lib/download';
import { tr } from '../lib/i18n';
import { legacyKey, USER_STATE_PREFIX } from '../lib/profiles';

/** Everything saved for the users on this device, without API keys or PIN data. */
function rescueCopy(): string {
  const copy: Record<string, unknown> = {};
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(USER_STATE_PREFIX) && !key?.startsWith(legacyKey(USER_STATE_PREFIX))) continue;
    try {
      copy[key] = JSON.parse(localStorage.getItem(key) ?? 'null', (name, value: unknown) =>
        /^(backupKey|aiOwnApiKey|aiGeminiApiKey|appLockPinHash|appLockPinSalt|appLockCredentialId|appLockPasskeyIds)$/.test(name) ? '' : value,
      );
    } catch {
      copy[key] = null;
    }
  }
  return JSON.stringify(copy, null, 2);
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="lock-screen" role="alert">
        <div className="lock-card">
          <h1>{tr('crash.title')}</h1>
          <p>{tr('crash.message')}</p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => window.location.reload()}>
            {tr('crash.reload')}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => downloadText('easy-pockie-rescue.json', rescueCopy(), 'application/json')}>
            {tr('profiles.unreadableDownload')}
          </button>
        </div>
      </div>
    );
  }
}
