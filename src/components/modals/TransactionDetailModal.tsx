import type { Transaction } from '../../types/finance';
import { formatSignedCurrency, getTransactionTitle } from '../../utils/finance';
import { Button, Modal } from '../ui';

export interface TransactionDetailModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

export function TransactionDetailModal({
  transaction,
  onClose,
  onEdit,
  onDelete,
}: TransactionDetailModalProps) {
  if (!transaction) return null;

  const title = getTransactionTitle(transaction);

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title="Transaction Details"
      description="Complete ledger record for this entry."
      size="md"
      footer={
        <>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              onDelete(transaction);
            }}
          >
            Delete
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              onClose();
              onEdit(transaction);
            }}
          >
            Edit Transaction
          </Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E3DC] dark:border-[#233442]">
          <div>
            <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">
              {transaction.type === 'income' ? 'Income Deposit' : 'Expense Outflow'}
            </p>
            <h3 className="font-display text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">{title}</h3>
          </div>
          <p
            className={[
              'font-mono tabular-nums text-xl font-semibold whitespace-nowrap',
              transaction.type === 'income'
                ? 'text-[#15693F] dark:text-[#6EE7A8]'
                : 'text-[#15232D] dark:text-[#F1F5F8]',
            ].join(' ')}
          >
            {formatSignedCurrency(transaction.amount, transaction.type)}
          </p>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Category</dt>
            <dd className="mt-1 font-medium text-[#15232D] dark:text-[#F1F5F8]">{transaction.category}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Payment Method</dt>
            <dd className="mt-1 font-medium text-[#15232D] dark:text-[#F1F5F8]">{transaction.paymentMethod}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Transaction Date</dt>
            <dd className="mt-1 font-mono tabular-nums text-[#15232D] dark:text-[#F1F5F8]">{transaction.date}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Transaction Type</dt>
            <dd
              className={[
                'mt-1 font-medium',
                transaction.type === 'income'
                  ? 'text-[#15693F] dark:text-[#6EE7A8]'
                  : 'text-[#15232D] dark:text-[#F1F5F8]',
              ].join(' ')}
            >
              {transaction.type === 'income' ? 'Income' : 'Expense'}
            </dd>
          </div>
        </dl>

        <div className="pt-4 border-t border-[#E2E3DC] dark:border-[#233442]">
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Description</p>
          <p className="mt-1.5 text-sm text-[#334155] dark:text-[#CAD6E0] leading-relaxed whitespace-pre-line">
            {transaction.description?.trim()
              ? transaction.description
              : 'No additional notes recorded for this transaction.'}
          </p>
        </div>
      </div>
    </Modal>
  );
}
