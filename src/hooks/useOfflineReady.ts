import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

const LOCAL_OFFLINE_ASSETS = [
  '/assets/driver_photo_512.jpg',
  '/assets/driver_photo_64.jpg',
  '/assets/car_driver_head_512.jpg',
  '/assets/driver_victory_full.jpg',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

async function ensureLocalAssetsCached(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await caches.open('ghat-drive-local-assets-v1');
    await Promise.all(
      LOCAL_OFFLINE_ASSETS.map(async (url) => {
        const hit = await cache.match(url);
        if (!hit) {
          try {
            await cache.add(url);
          } catch {
            // ignore if temporarily unreachable
          }
        }
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function useOfflineReady() {
  const [offlineReady, setOfflineReady] = useState(false);
  const [showReadyToast, setShowReadyToast] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let active = true;
    let toastTimer = 0;

    const markReady = () => {
      if (!active) return;
      setOfflineReady((prev) => {
        if (!prev) {
          setShowReadyToast(true);
          toastTimer = window.setTimeout(() => {
            if (active) setShowReadyToast(false);
          }, 6000);
        }
        return true;
      });
    };

    try {
      registerSW({
        immediate: true,
        onOfflineReady() {
          void ensureLocalAssetsCached().finally(markReady);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration?.active) {
            void ensureLocalAssetsCached().finally(markReady);
          }
        },
      });
    } catch {
      // Service worker unsupported or blocked in preview context
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg?.active) {
            return ensureLocalAssetsCached().finally(markReady);
          }
          return undefined;
        })
        .catch(() => {
          // ignore
        });
    }

    return () => {
      active = false;
      window.clearTimeout(toastTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return {
    offlineReady,
    showReadyToast,
    isOnline,
    dismissToast: () => setShowReadyToast(false),
  };
}
