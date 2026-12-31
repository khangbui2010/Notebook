import React from 'react';
import {getCoverOption} from '../../constants/covers';

interface NotebookCoverProps {
  name: string;
  coverColor: string;
  size?: 'sm' | 'md' | 'lg';
  showRibbon?: boolean;
  className?: string;
}

export const NotebookCover: React.FC<NotebookCoverProps> = ({
  name,
  coverColor,
  size = 'md',
  showRibbon = true,
  className = '',
}) => {
  const palette = getCoverOption(coverColor);
  const dims =
    size === 'sm'
      ? 'h-32 w-24'
      : size === 'lg'
        ? 'h-[320px] w-[240px]'
        : 'h-56 w-42';

  const labelTextSize =
    size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-[22px]' : 'text-[15px]';

  return (
    <div
      className={`relative select-none rounded-r-xl rounded-l-md ${dims} ${className}`}
      style={{
        backgroundColor: palette.cover,
        boxShadow:
          '10px 14px 28px -12px rgba(24, 28, 34, 0.35), 2px 3px 6px rgba(24, 28, 34, 0.14)',
      }}
    >
      {/* Cream paper block edge peeking out on the right */}
      <div
        className="absolute inset-y-1.5 -right-1.5 w-2 rounded-r-[4px] border-y border-r border-[#d9d0be]"
        style={{
          background:
            'repeating-linear-gradient(to right, #fbf7ee, #fbf7ee 2px, #e8e0cf 2px, #e8e0cf 3px)',
        }}
        aria-hidden="true"
      />

      {/* Bound spine */}
      <div
        className="absolute inset-y-0 left-0 w-[16%] rounded-l-md"
        style={{
          backgroundColor: palette.spine,
          borderRight: `2px solid ${palette.accent}`,
        }}
        aria-hidden="true"
      >
        {/* Subtle stitching dots along spine */}
        <div className="flex h-full flex-col items-center justify-evenly py-4">
          {[0, 1, 2, 3, 4].map((dot) => (
            <span
              key={dot}
              className="block h-1.5 w-1.5 rounded-full bg-[#fbf7ee]/55"
            />
          ))}
        </div>
      </div>

      {/* Top bookmark ribbon */}
      {showRibbon && (
        <svg
          viewBox="0 0 24 38"
          className={`absolute -top-0.5 right-[14%] ${size === 'sm' ? 'w-3' : size === 'lg' ? 'w-7' : 'w-5'}`}
          aria-hidden="true"
        >
          <path d="M0 0H24V38L12 28L0 38V0Z" fill={palette.ribbon} />
        </svg>
      )}

      {/* Cream label sticker on front cover */}
      <div
        className="absolute left-[25%] right-[11%] top-[22%] bottom-[26%] flex flex-col justify-center overflow-hidden rounded-[6px] bg-[#fbf7ee] px-3 py-2 shadow-sm"
        style={{border: '1px solid rgba(0, 0, 0, 0.08)'}}
      >
        {/* Tiny red margin line inside label */}
        <div
          className="absolute inset-y-2 left-2.5 w-[1px] bg-[#df8282]/80"
          aria-hidden="true"
        />
        {/* Faint ruled lines behind label title */}
        <div
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent 0, transparent 19px, #c4d8e8 19px, #c4d8e8 20px)',
            backgroundPosition: '0 10px',
          }}
          aria-hidden="true"
        />
        <p
          className={`relative line-clamp-3 break-words pl-2 font-normal leading-snug text-[#1f242b] ${labelTextSize}`}
          style={{fontFamily: 'var(--notebook-default-font)'}}
        >
          {name.trim() || 'Vở ghi chép'}
        </p>
      </div>
    </div>
  );
};
