import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  tone?: 'default' | 'muted' | 'sage' | 'navy';
}

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-7',
};

const TONE_CLASSES: Record<NonNullable<CardProps['tone']>, string> = {
  default:
    'bg-white border border-[#E2E3DC] text-[#15232D] dark:bg-[#13202A] dark:border-[#233442] dark:text-[#F1F5F8]',
  muted:
    'bg-[#F5F5F0] border border-[#E2E3DC] text-[#15232D] dark:bg-[#0F1922] dark:border-[#233442] dark:text-[#F1F5F8]',
  sage:
    'bg-[#EEF7F2] border border-[#C5E3D2] text-[#15232D] dark:bg-[#142B22] dark:border-[#244D3D] dark:text-[#F1F5F8]',
  navy: 'bg-[#15232D] border border-[#1E3240] text-white dark:bg-[#0E1820] dark:border-[#233442]',
};

export function Card({
  padding = 'md',
  tone = 'default',
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        'rounded-[14px] shadow-[0_1px_2px_rgba(21,35,45,0.04)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.28)]',
        TONE_CLASSES[tone],
        PADDING_CLASSES[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = '',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={['flex items-start justify-between gap-4 mb-4', className].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}

export function CardTitle({
  className = '',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <h2
      className={['font-display text-[17px] font-semibold tracking-[-0.015em] leading-snug', className]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </h2>
  );
}

export function CardDescription({
  className = '',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={['text-sm font-medium text-[#1E293B] dark:text-[#E2E8F0] leading-relaxed', className]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </p>
  );
}

export function CardFooter({
  className = '',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={[
        'mt-5 pt-4 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-3',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}
