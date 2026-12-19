import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'sage' | 'gold' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#15232D] text-white hover:bg-[#1E3240] active:bg-[#0E1820] border border-transparent dark:bg-[#C5E3D2] dark:text-[#15232D] dark:hover:bg-[#D5EDE0] dark:active:bg-[#B2D7C2]',
  secondary:
    'bg-white text-[#15232D] border border-[#E2E3DC] hover:bg-[#F5F5F0] hover:border-[#CFD1C8] dark:bg-[#13202A] dark:text-[#F1F5F8] dark:border-[#233442] dark:hover:bg-[#1A2B37] dark:hover:border-[#344B5E]',
  sage:
    'bg-[#C5E3D2] text-[#164A31] border border-[#B2D7C2] hover:bg-[#B6DAC5] dark:bg-[#18382B] dark:text-[#A6D9BE] dark:border-[#275643] dark:hover:bg-[#1E4636]',
  gold:
    'bg-[#FAF4E6] text-[#6D4F18] border border-[#E4D1A5] hover:bg-[#F4E9CF] dark:bg-[#2A2315] dark:text-[#E5C88E] dark:border-[#4B3D22] dark:hover:bg-[#352C1B]',
  ghost:
    'bg-transparent text-[#334155] border border-transparent hover:bg-[#ECECE5] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:bg-[#1A2B37] dark:hover:text-[#F1F5F8]',
  danger:
    'bg-[#FEF3F2] text-[#B42318] border border-[#FECDCA] hover:bg-[#FEE4E2] dark:bg-[#2E181A] dark:text-[#FCA5A5] dark:border-[#5D2A2D] dark:hover:bg-[#3B1F22]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3.5 py-1.5 text-[13px] gap-1.5 rounded-[8px]',
  md: 'min-h-[40px] px-4 py-2 text-sm gap-2 rounded-[10px]',
  lg: 'min-h-[44px] px-5 py-2.5 text-[15px] gap-2 rounded-[10px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  leftIcon,
  rightIcon,
  fullWidth = false,
  className = '',
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={[
        'inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer',
        'transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {leftIcon ? <span className="shrink-0 inline-flex items-center">{leftIcon}</span> : null}
      <span>{children}</span>
      {rightIcon ? <span className="shrink-0 inline-flex items-center">{rightIcon}</span> : null}
    </button>
  );
}
