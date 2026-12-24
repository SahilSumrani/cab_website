'use client';
import { useState } from 'react';
import { api, errorText } from '../api';
export function NotificationSettings() {
  const [message, setMessage] = useState(
      'Ride alerts need browser permission and a configured delivery service.',
    ),
    [busy, setBusy] = useState(false);
  return (
    <section className="notification-settings">
      <h2>Ride notifications</h2>
      <p role="status">{message}</p>
      <div className="actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={async () => {
            if (
              !window.isSecureContext ||
              !('Notification' in window) ||
              !('serviceWorker' in navigator) ||
              !('PushManager' in window)
            ) {
              setMessage(
                'Web push is unavailable here. On supported iPhones, open the installed Home Screen web app.',
              );
              return;
            }
            if (Notification.permission === 'denied') {
              setMessage(
                'Notifications are blocked in browser settings. We will not repeatedly ask.',
              );
              return;
            }
            setBusy(true);
            try {
              const config = await api<{ enabled: boolean; publicKey?: string }>(
                '/notifications/config',
              );
              if (!config.enabled || !config.publicKey) {
                setMessage(
                  'Push delivery is not configured. Keep the tracking page open for updates.',
                );
                return;
              }
              const permission = await Notification.requestPermission();
              if (permission !== 'granted') {
                setMessage(
                  'Notifications are not enabled. Your ride status remains available on the website.',
                );
                return;
              }
              await navigator.serviceWorker.register('/sw.js');
              const registration = await navigator.serviceWorker.ready;
              const existing = await registration.pushManager.getSubscription();
              const base64 = config.publicKey.replaceAll('-', '+').replaceAll('_', '/');
              const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
              const key = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);
              const subscription =
                existing ??
                (await registration.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: key,
                }));
              await api('/notifications/subscriptions', subscription.toJSON());
              setMessage('Ride notifications enabled for this browser.');
            } catch (e) {
              setMessage(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Enable ride alerts
        </button>
        <button
          disabled={busy}
          onClick={() => {
            setMessage('You can enable notifications later. No browser permission was requested.');
            try {
              localStorage.setItem('mileway:push-choice', 'declined');
            } catch {}
          }}
        >
          Not now
        </button>
      </div>
    </section>
  );
}
