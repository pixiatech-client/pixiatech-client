export type DevicePlatform = 'android' | 'ios' | 'desktop';

/**
 * Firestore-ready document shape for storing multiple push notification
 * device tokens per user (to be connected to Firebase Cloud Messaging in Antigravity).
 * Collection suggestion: users/{userId}/devices/{deviceId}
 */
export interface UserDeviceToken {
  id: string;
  userId: string;
  role: string;
  token: string;
  platform: DevicePlatform;
  browser: string;
  enabled: boolean;
  createdAt: string;
  lastSeenAt: string;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function getDevicePlatform(): DevicePlatform {
  if (isIosDevice()) return 'ios';
  if (isAndroidDevice()) return 'android';
  return 'desktop';
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & {standalone?: boolean};
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}

export function detectBrowserLabel(): string {
  if (typeof navigator === 'undefined') return 'Navigateur';
  const ua = navigator.userAgent || '';
  if (/Edg\//.test(ua)) return 'Edge';
  if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return 'Chrome';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return 'Safari';
  return 'Navigateur';
}

export async function registerUserDeviceStub(
  payload: {
    token: string;
    platform: DevicePlatform;
    browser: string;
    enabled: boolean;
  },
  bearerToken?: string | null,
): Promise<boolean> {
  try {
    const res = await fetch('/api/estimation-new/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(bearerToken ? {Authorization: `Bearer ${bearerToken}`} : {}),
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}
