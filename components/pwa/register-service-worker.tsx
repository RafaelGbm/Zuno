'use client';

import { useEffect } from 'react';

/** Registra o service worker (só em produção, para não atrapalhar o hot reload do dev). */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch((error: unknown) => {
      console.warn('Service worker não registrado', error);
    });
  }, []);
  return null;
}
