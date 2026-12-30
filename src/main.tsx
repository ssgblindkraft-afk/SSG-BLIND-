import {Capacitor} from '@capacitor/core';
import {SplashScreen} from '@capacitor/splash-screen';
import {StatusBar, Style} from '@capacitor/status-bar';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (Capacitor.isNativePlatform()) {
  StatusBar.setOverlaysWebView({overlay: false}).catch(() => {});
  StatusBar.setStyle({style: Style.Dark}).catch(() => {});
  StatusBar.setBackgroundColor({color: '#0F172A'}).catch(() => {});
  SplashScreen.hide().catch(() => {});
} else if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });

    const checkSwUpdate = (registration?: ServiceWorkerRegistration) => {
      if (!registration) return;
      registration.update().catch(() => {});
    };

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        // Check immediately after boot, every 5 minutes, and whenever the user returns to the tab
        setTimeout(() => checkSwUpdate(registration), 3000);
        setInterval(() => checkSwUpdate(registration), 5 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkSwUpdate(registration);
          }
        });
        window.addEventListener('online', () => checkSwUpdate(registration));
      },
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          registration.unregister().catch(() => {});
        }
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
