import {Download} from 'lucide-react';
import React from 'react';

interface PWAInstallButtonProps {
  isInstalled: boolean;
  isInstallable: boolean;
  onInstall: () => void;
  onShowGuide: () => void;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  isInstalled,
  isInstallable,
  onInstall,
  onShowGuide,
  compact = false,
}) => {
  // Hide completely when already running as an installed Windows/desktop PWA
  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      onInstall();
    } else {
      onShowGuide();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[var(--accent)]/35 bg-[var(--surface-input)] font-medium text-[var(--chrome-active-ink)] transition-colors hover:bg-[var(--chrome-active)] ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
      }`}
      title={
        isInstallable
          ? 'Cài ứng dụng về máy tính Windows để mở riêng và dùng offline'
          : 'Xem hướng dẫn cài đặt trên Chrome hoặc Edge'
      }
    >
      <Download className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={1.8} />
      <span>Tải ứng dụng</span>
    </button>
  );
};
