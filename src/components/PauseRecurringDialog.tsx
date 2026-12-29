import type { PausePreview } from '../lib/entryActions';
import { formatDateShort } from '../lib/date';
import { useT } from '../lib/i18n';
import { ConfirmDialog } from './Sheet';

/** Shown before pausing a recurrence that still has future entries to remove. */
export function PauseRecurringDialog({
  preview,
  onConfirm,
  onCancel,
}: {
  preview: PausePreview | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const params = { count: preview?.count ?? 0, date: preview ? formatDateShort(preview.from) : '' };
  return (
    <ConfirmDialog
      open={preview !== null}
      title={t('recurring.pauseTitle')}
      message={`${t(params.count === 1 ? 'recurring.pauseSingular' : 'recurring.pausePlural', params)} ${t('recurring.pauseNote')}`}
      confirmLabel={t('recurring.pauseConfirm')}
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
