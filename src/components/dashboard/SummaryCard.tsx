import type { ReactNode } from 'react';
import { Card } from '../ui';

export interface SummaryCardProps {
  title: string;
  value: string;
  subtitle: string;
  tone?: 'default' | 'navy' | 'sage';
  icon?: ReactNode;
  loading?: boolean;
}

export function SummaryCard({
  title,
  value,
  subtitle,
  tone = 'default',
  icon,
  loading = false,
}: SummaryCardProps) {
  const titleColor =
    tone === 'navy'
      ? 'text-[#E2E8F0]'
      : tone === 'sage'
        ? 'text-[#164A31] dark:text-[#A6D9BE]'
        : 'text-[#1E293B] dark:text-[#E2E8F0]';

  const valueColor =
    tone === 'navy' ? 'text-white' : 'text-[#0F172A] dark:text-[#F8FAFC]';

  const subtitleColor =
    tone === 'navy'
      ? 'text-[#C5E3D2]'
      : tone === 'sage'
        ? 'text-[#164A31] dark:text-[#A6D9BE]'
        : 'text-[#334155] dark:text-[#CBD5E1]';

  const skeletonBg =
    tone === 'navy'
      ? 'bg-white/15'
      : tone === 'sage'
        ? 'bg-[#164A31]/15 dark:bg-[#A6D9BE]/15'
        : 'bg-[#ECECE5] dark:bg-[#1E3240]';

  return (
    <Card tone={tone} padding="md">
      <div className="flex items-center justify-between gap-2">
        <p className={`text-sm font-semibold leading-snug ${titleColor}`}>{title}</p>
        {icon ? <span className="shrink-0">{icon}</span> : null}
      </div>

      {loading ? (
        <div className="mt-2.5 space-y-2.5" aria-busy="true">
          <div className={`h-7 w-32 rounded-[8px] animate-pulse ${skeletonBg}`} />
          <div className={`h-3.5 w-40 rounded-[6px] animate-pulse ${skeletonBg}`} />
        </div>
      ) : (
        <>
          <p className={`mt-2 font-mono tabular-nums text-2xl font-bold leading-tight ${valueColor}`}>
            {value}
          </p>
          <p className={`mt-2 text-sm font-medium leading-snug ${subtitleColor}`}>{subtitle}</p>
        </>
      )}
    </Card>
  );
}
