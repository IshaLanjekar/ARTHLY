export const FINANCIAL_QUOTES: readonly string[] = [
  '“Do not save what is left after spending, but spend what is left after saving.” — Warren Buffett',
  '“A budget is telling your money where to go instead of wondering where it went.” — Dave Ramsey',
  '“Beware of little expenses; a small leak will sink a great ship.” — Benjamin Franklin',
  '“Wealth consists not in having great possessions, but in having few wants.” — Epictetus',
  '“Financial freedom is available to those who learn about it and work for it.” — Robert Kiyosaki',
  '“Save a little money each month and at the end of the year you will be surprised at how little you have—unless you invest it wisely.” — Ernest Haskins',
  '“It is not your salary that makes you rich, it is your spending habits.” — Charles A. Jaffe',
  '“Compound interest is the eighth wonder of the world. He who understands it, earns it.” — Albert Einstein',
  '“The quickest way to double your money is to fold it in half and put it back in your pocket.” — Will Rogers',
  '“Never spend your money before you have earned it.” — Thomas Jefferson',
  '“A penny saved is two pence clear.” — Benjamin Franklin',
  '“Discipline is choosing between what you want now and what you want most.” — Abraham Lincoln',
  '“The habit of saving is itself an education; it fosters every virtue.” — T.T. Munger',
  '“Money grows on the tree of persistence.” — Japanese Proverb',
  '“You must gain control over your money or the lack of it will forever control you.” — Dave Ramsey',
  '“Financial peace is not the acquisition of stuff. It is learning to live on less than you make.” — Dave Ramsey',
  '“Rich people stay rich by living like they are broke. Broke people stay broke by living like they are rich.” — Unknown',
  '“Before you speak, listen. Before you spend, earn. Before you invest, investigate.” — William Arthur Ward',
  '“Small daily improvements in your budget create lasting financial independence.” — Arthly Ledger',
  '“Every dollar assigned a purpose works harder than an unbudgeted paycheck.” — Arthly Ledger',
  '“He who buys what he does not need steals from himself.” — Swedish Proverb',
  '“Frugality includes all the other virtues.” — Marcus Tullius Cicero',
  '“Goals turn quiet monthly savings into measurable freedom.” — Arthly Ledger',
  '“An emergency fund turns a financial crisis into a minor inconvenience.” — Unknown',
  '“Live below your means today so your future self has room to choose tomorrow.” — Unknown',
  '“Consistency in saving outpaces intensity every single year.” — Unknown',
  '“Tracking every expense is the first act of financial self-respect.” — Unknown',
  '“Time is the strongest ally of a patient saver.” — Unknown',
  '“True wealth is having the margin to say yes to what matters most.” — Unknown',
  '“Know what you own, and know why you own it.” — Peter Lynch',
  '“Measure progress by your savings rate, not just your income.” — Unknown',
];

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDayIndexForDate(date: Date = new Date()): number {
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const currentDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((currentDay.getTime() - startOfYear.getTime()) / 86_400_000);
  // Offset by year so Jan 1 of different years rotates cleanly
  return (date.getFullYear() * 366 + diffDays) % FINANCIAL_QUOTES.length;
}

export function getDailyQuote(date: Date = new Date()): string {
  const index = getDayIndexForDate(date);
  return FINANCIAL_QUOTES[index];
}
