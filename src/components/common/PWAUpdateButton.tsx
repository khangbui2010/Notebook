import {RefreshCw} from 'lucide-react';
import React from 'react';

interface PWAUpdateButtonProps {
  hasUpdate: boolean;
  onUpdate: () => void;
  compact?: boolean;
}

export const PWAUpdateButton: React.FC<PWAUpdateButtonProps> = ({
  hasUpdate,
  onUpdate,
  compact = false,
}) => {
  if (!hasUpdate) return null;

  return (
    <button
      type="button"
      onClick={onUpdate}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-[#1e3a5f] font-medium text-white transition-colors hover:bg-[#162c48] ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
      }`}
      title="Có phiên bản mới. Bấm để cập nhật (nội dung đang viết sẽ không tự bị mất)"
    >
      <RefreshCw className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={1.8} />
      <span>Cập nhật</span>
    </button>
  );
};
