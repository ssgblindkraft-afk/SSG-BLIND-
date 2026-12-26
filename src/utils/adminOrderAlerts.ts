// Multi-device Admin New-Order Ringtone, Vibration, and Notification helper

const SOUND_ENABLED_STORAGE_KEY = 'ssg_admin_sound_enabled_v1';

let sharedAudioCtx: AudioContext | null = null;
let activeRingTimer: number | null = null;
let isAudioUnlocked = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

export function getAdminSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_ENABLED_STORAGE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setAdminSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
  if (!enabled) {
    stopAdminOrderRing();
  }
}

export function ensureAdminAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  if (sharedAudioCtx.state === 'running') {
    isAudioUnlocked = true;
  }
  return sharedAudioCtx;
}

export function unlockAdminAudioOnGesture(): void {
  const ctx = ensureAdminAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        isAudioUnlocked = true;
      }).catch(() => {});
    } else {
      isAudioUnlocked = true;
    }
    // Play a near-silent 1-sample buffer to unlock iOS/Android Safari audio
    if (!isAudioUnlocked) {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore audio context unlock failure
  }
}

function playSinglePhoneChimeBurst(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const ringNotes = [
    { start: 0, dur: 0.14, freq1: 880, freq2: 1174.66 },
    { start: 0.16, dur: 0.16, freq1: 1046.5, freq2: 1318.51 },
    { start: 0.38, dur: 0.14, freq1: 880, freq2: 1174.66 },
    { start: 0.54, dur: 0.22, freq1: 1046.5, freq2: 1567.98 },
  ];

  for (const n of ringNotes) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();

    oscA.type = 'triangle';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(n.freq1, now + n.start);
    oscB.frequency.setValueAtTime(n.freq2, now + n.start);

    gain.gain.setValueAtTime(0.0001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(0.28, now + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(ctx.destination);

    oscA.start(now + n.start);
    oscB.start(now + n.start);
    oscA.stop(now + n.start + n.dur + 0.02);
    oscB.stop(now + n.start + n.dur + 0.02);
  }
}

export function stopAdminOrderRing(): void {
  if (activeRingTimer !== null) {
    window.clearInterval(activeRingTimer);
    activeRingTimer = null;
  }
}

/**
 * Plays a clear multi-burst phone-style order ringtone across Admin devices (~5s)
 * and vibrates on supported mobile phones.
 */
export function triggerAdminOrderRing(forceSound = false): boolean {
  if (typeof window === 'undefined') return false;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([280, 110, 280, 110, 420]);
    }
  } catch {
    // Ignore vibration errors
  }

  if (!forceSound && !getAdminSoundEnabled()) {
    return false;
  }

  const ctx = ensureAdminAudioContext();
  if (!ctx) return false;

  stopAdminOrderRing();

  const startBurst = () => {
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          playSinglePhoneChimeBurst(ctx);
        }).catch(() => {});
      } else {
        playSinglePhoneChimeBurst(ctx);
      }
    } catch {
      // Ignore playback error
    }
  };

  startBurst();
  let repeatCount = 0;
  activeRingTimer = window.setInterval(() => {
    repeatCount += 1;
    if (repeatCount >= 3 || (!forceSound && !getAdminSoundEnabled())) {
      stopAdminOrderRing();
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([240, 100, 240]);
      }
    } catch {
      // Ignore
    }
    startBurst();
  }, 1400);

  return true;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBrowserOrderNotification(params: {
  orderNumber: string;
  dealerCompany: string;
  dealerCode?: string;
  shadeSummary?: string;
  totalSqFt?: number;
  totalUnits?: number;
  onFocusOrder?: () => void;
}): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  try {
    const codeLabel = params.dealerCode ? ` (${params.dealerCode})` : '';
    const title = `New Order ${params.orderNumber} · ${params.dealerCompany}${codeLabel}`;
    const parts = [
      params.shadeSummary ? `Shade: ${params.shadeSummary}` : null,
      typeof params.totalSqFt === 'number' && params.totalSqFt > 0
        ? `Total: ${params.totalSqFt.toFixed(2)} sq ft`
        : null,
      typeof params.totalUnits === 'number' ? `${params.totalUnits} pcs` : null,
    ].filter(Boolean);
    const body = parts.join(' | ') || 'Tap to view order details in SSG Admin Portal.';

    const notif = new Notification(title, {
      body,
      icon: '/assets/ssg-logo-white.png',
      tag: `ssg-order-${params.orderNumber}`,
      requireInteraction: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      params.onFocusOrder?.();
      notif.close();
    };
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification instead of new Notification()
  }
}
