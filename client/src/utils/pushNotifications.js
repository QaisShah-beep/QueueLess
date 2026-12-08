import { api } from '../api.js';

const OPTOUT_KEY_PREFIX = 'queueless_push_disabled_';

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getNotificationPermission() {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function isTokenPushOptedOut(tokenId) {
  if (!tokenId || typeof localStorage === 'undefined') return false;
  return localStorage.getItem(`${OPTOUT_KEY_PREFIX}${tokenId}`) === 'true';
}

export function setTokenPushOptedOut(tokenId, disabled) {
  if (!tokenId || typeof localStorage === 'undefined') return;
  if (disabled) {
    localStorage.setItem(`${OPTOUT_KEY_PREFIX}${tokenId}`, 'true');
  } else {
    localStorage.removeItem(`${OPTOUT_KEY_PREFIX}${tokenId}`);
  }
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerPushServiceWorker() {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function getExistingPushSubscription() {
  if (!isPushSupported() || Notification.permission !== 'granted') return null;
  try {
    const registration = await registerPushServiceWorker();
    if (!registration) return null;
    const subscription = await registration.pushManager.getSubscription();
    return subscription ? subscription.toJSON() : null;
  } catch {
    return null;
  }
}

async function ensureBrowserPushSubscription() {
  const registration = await registerPushServiceWorker();
  if (!registration) {
    throw new Error('Browser push notifications are not supported.');
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const vapid = await api('/public/push/vapid-public-key');
    if (!vapid?.enabled || !vapid?.publicKey) {
      throw new Error('Desktop push notifications are not configured on the server.');
    }
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
    });
  }

  return { registration, subscription };
}

export async function subscribeTokenToPush(tokenId, { showConfirmation = true } = {}) {
  if (!isPushSupported()) {
    return { status: 'unsupported', message: 'Desktop push notifications are not supported in this browser.' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      status: 'denied',
      message: 'Notifications are blocked by your browser settings. Please allow notifications in site settings to enable alerts.',
    };
  }

  const { registration, subscription } = await ensureBrowserPushSubscription();
  const payload = subscription.toJSON();

  await api(`/public/token/${tokenId}/push-subscribe`, {
    method: 'POST',
    body: { subscription: payload },
  });

  setTokenPushOptedOut(tokenId, false);

  if (showConfirmation && registration?.showNotification) {
    registration
      .showNotification('QueueLess Desktop Alerts Enabled', {
        body: 'You will be notified here when your turn is approaching or called.',
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        tag: `queueless-enabled-${tokenId}`,
        data: { url: `/token/${tokenId}`, tokenId },
      })
      .catch(() => {});
  }

  return { status: 'subscribed', endpoint: payload.endpoint };
}

export async function syncExistingPushForToken(tokenId) {
  if (!isPushSupported() || Notification.permission !== 'granted' || isTokenPushOptedOut(tokenId)) {
    return { status: 'skipped' };
  }

  try {
    const { subscription } = await ensureBrowserPushSubscription();
    const payload = subscription.toJSON();
    const statusRes = await api(
      `/public/token/${tokenId}/push-status?endpoint=${encodeURIComponent(payload.endpoint)}`
    );
    if (!statusRes?.subscribed) {
      await api(`/public/token/${tokenId}/push-subscribe`, {
        method: 'POST',
        body: { subscription: payload },
      });
    }
    return { status: 'subscribed', endpoint: payload.endpoint };
  } catch {
    return { status: 'error' };
  }
}

export async function unsubscribeTokenFromPush(tokenId) {
  setTokenPushOptedOut(tokenId, true);
  if (!isPushSupported()) return { status: 'disabled' };

  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (subscription) {
      await api(`/public/token/${tokenId}/push-unsubscribe`, {
        method: 'POST',
        body: { endpoint: subscription.endpoint },
      });
    }
  } catch {
    // Still mark locally opted out even if network unsubscribe fails
  }
  return { status: 'disabled' };
}
