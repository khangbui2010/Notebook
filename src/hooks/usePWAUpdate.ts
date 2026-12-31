import {useRegisterSW} from 'virtual:pwa-register/react';

/**
 * Manual-update PWA hook (registerType: 'prompt').
 * Never reloads automatically so unsaved notebook edits are never lost.
 */
export function usePWAUpdate() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      // Check for new versions once per hour while online
      window.setInterval(() => {
        if (navigator.onLine) {
          registration.update().catch(() => {});
        }
      }, 60 * 60 * 1000);
    },
    onRegisterError() {
      // Offline / dev fallback: ignore silently
    },
  });

  const applyUpdate = () => {
    void updateServiceWorker(true);
  };

  const dismissUpdate = () => {
    setNeedRefresh(false);
  };

  return {
    hasUpdate: needRefresh,
    applyUpdate,
    dismissUpdate,
  };
}
