import type { Transaction } from '../../types/finance';
import { formatSignedCurrency, getTransactionTitle } from '../../utils/finance';
import { Button, Modal } from '../ui';

export interface ConfirmDeleteModalProps {
  transaction: Transaction | null;
  deleting?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (id: string) => Promise<void>;
}

export function ConfirmDeleteModal({
  transaction,
  deleting = false,
  error = null,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  if (!transaction) return null;

  const title = getTransactionTitle(transaction);

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={() => {
        if (!deleting) onCancel();
      }}
      title="Confirm Transaction Deletion"
      description="This action permanently removes the entry from your ledger and updates dashboard calculations."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={deleting}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={deleting}
            onClick={() => void onConfirm(transaction.id)}
          >
            {deleting ? 'Deleting...' : 'Delete Transaction'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error ? (
          <div
            role="alert"
            className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        ) : null}

        <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0] dark:border-[#233442] dark:bg-[#0F1922] p-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8] truncate">{title}</p>
            <p className="mt-0.5 text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
              {transaction.category} · {transaction.date}
            </p>
          </div>
          <p
            className={[
              'font-mono tabular-nums text-sm font-semibold whitespace-nowrap shrink-0',
              transaction.type === 'income'
                ? 'text-[#15693F] dark:text-[#6EE7A8]'
                : 'text-[#15232D] dark:text-[#F1F5F8]',
            ].join(' ')}
          >
            {formatSignedCurrency(transaction.amount, transaction.type)}
          </p>
        </div>
      </div>
    </Modal>
  );
}
