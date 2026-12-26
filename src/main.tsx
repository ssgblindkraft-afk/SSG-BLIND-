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
    registerSW({immediate: true});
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
