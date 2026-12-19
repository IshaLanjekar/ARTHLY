import { useState } from 'react';
import { FINANCIAL_QUOTES } from '../../utils/dailyQuote';

export function DailyQuote() {
  const [quote] = useState(() => {
    const randomIndex = Math.floor(Math.random() * FINANCIAL_QUOTES.length);
    return FINANCIAL_QUOTES[randomIndex];
  });

  return (
    <div className="rounded-[16px] bg-white border border-[#E2E3DC] dark:bg-[#13202A] dark:border-[#233442] px-6 py-4 shadow-[0_1px_3px_rgba(21,35,45,0.06)]">
      <blockquote className="text-base text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed font-medium">
        {quote}
      </blockquote>
    </div>
  );
}
