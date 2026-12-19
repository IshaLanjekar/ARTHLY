import { useEffect, useId, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg';
  footer?: ReactNode;
  children: ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  children,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#15232D]/45 dark:bg-black/65 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={[
          'w-full bg-white border border-[#E2E3DC] rounded-[18px]',
          'dark:bg-[#13202A] dark:border-[#233442] dark:text-[#F1F5F8]',
          'shadow-[0_20px_48px_-12px_rgba(21,35,45,0.18)] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.6)]',
          'overflow-hidden',
          SIZE_CLASSES[size],
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E2E3DC] dark:border-[#233442]">
          <div>
            <h2 id={titleId} className="font-display text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1.5 text-sm text-[#334155] dark:text-[#CAD6E0] leading-relaxed">
                {description}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-[8px] text-[#334155] hover:bg-[#F5F5F0] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:bg-[#1A2B37] dark:hover:text-[#F1F5F8] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-5 max-h-[75vh] overflow-y-auto">{children}</div>

        {footer ? (
          <div className="px-6 py-4 bg-[#F5F5F0] border-t border-[#E2E3DC] dark:bg-[#0F1922] dark:border-[#233442] flex items-center justify-end gap-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
