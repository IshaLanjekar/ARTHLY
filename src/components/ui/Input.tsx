import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  prefixNode?: ReactNode;
  suffixNode?: ReactNode;
}

export function Input({
  label,
  helperText,
  error,
  prefixNode,
  suffixNode,
  id,
  className = '',
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label htmlFor={inputId} className="text-sm font-semibold text-[#334155] dark:text-[#F1F5F8]">
          {label}
        </label>
      ) : null}

      <div
        className={[
          'flex items-center min-h-[42px] rounded-[10px] bg-white border transition-colors duration-150',
          'dark:bg-[#0F1922]',
          'focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-[#15232D] dark:focus-within:outline-[#C5E3D2]',
          error
            ? 'border-[#B42318] dark:border-[#F87171] focus-within:outline-[#B42318] dark:focus-within:outline-[#F87171]'
            : 'border-[#CFD1C8] hover:border-[#9CA8B1] dark:border-[#2C4050] dark:hover:border-[#3E586D]',
        ].join(' ')}
      >
        {prefixNode ? (
          <span className="pl-3.5 text-sm text-[#334155] dark:text-[#A6B5C1] shrink-0 select-none">
            {prefixNode}
          </span>
        ) : null}

        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          className={[
            'w-full bg-transparent px-3.5 py-2 text-[15px] sm:text-sm text-[#15232D] placeholder:text-[#334155]',
            'dark:text-[#F1F5F8] dark:placeholder:text-[#9AAAB7]',
            'focus:outline-none disabled:opacity-60',
            prefixNode ? 'pl-2' : '',
            suffixNode ? 'pr-2' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />

        {suffixNode ? (
          <span className="pr-3.5 text-sm text-[#334155] dark:text-[#A6B5C1] shrink-0 select-none">
            {suffixNode}
          </span>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5] leading-snug">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-xs text-[#334155] dark:text-[#A6B5C1] leading-relaxed">{helperText}</p>
      ) : null}
    </div>
  );
}

export interface SelectOption {
  label: string;
  value: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
  options: SelectOption[];
}

export function Select({
  label,
  helperText,
  error,
  options,
  id,
  className = '',
  ...props
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label htmlFor={selectId} className="text-sm font-semibold text-[#334155] dark:text-[#F1F5F8]">
          {label}
        </label>
      ) : null}

      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        className={[
          'min-h-[42px] w-full rounded-[10px] bg-white border px-3.5 py-2 text-sm text-[#15232D]',
          'dark:bg-[#0F1922] dark:text-[#F1F5F8]',
          'transition-colors duration-150 focus:outline-2 focus:outline-offset-0 focus:outline-[#15232D] dark:focus:outline-[#C5E3D2]',
          error
            ? 'border-[#B42318] dark:border-[#F87171] focus:outline-[#B42318] dark:focus:outline-[#F87171]'
            : 'border-[#CFD1C8] hover:border-[#9CA8B1] dark:border-[#2C4050] dark:hover:border-[#3E586D]',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-white text-[#15232D] dark:bg-[#0F1922] dark:text-[#F1F5F8]">
            {opt.label}
          </option>
        ))}
      </select>

      {error ? (
        <p role="alert" className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5] leading-snug">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-xs text-[#334155] dark:text-[#A6B5C1] leading-relaxed">{helperText}</p>
      ) : null}
    </div>
  );
}
