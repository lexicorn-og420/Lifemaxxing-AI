import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const iconDim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
  const textClass =
    size === 'sm'
      ? 'text-[15px] tracking-tight'
      : size === 'lg'
      ? 'text-[26px] tracking-tight'
      : 'text-[19px] tracking-tight';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <img
        src="/assets/aistudio/Lifemaxxing_AI_logo_PNG_e80eaba7.png"
        alt="Lifemaxxing AI logo"
        className={`${iconDim} object-contain mix-blend-multiply shrink-0`}
        width={40}
        height={40}
      />
      {showWordmark && (
        <span className={`font-bold text-[#111113] leading-none ${textClass}`}>
          Lifemaxxing <span className="text-[#5B6BE1]">AI</span>
        </span>
      )}
    </span>
  );
};
