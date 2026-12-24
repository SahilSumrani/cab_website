// Registration is a production-build concern; dev requests are never intercepted.
if (import.meta.env?.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}),
  );
}
export function notificationStatus({
  navigator,
  Notification,
  secure,
  pushSupported = typeof window !== 'undefined' && 'PushManager' in window,
}) {
  if (!secure || !Notification || !('serviceWorker' in navigator) || !pushSupported)
    return 'This browser does not support web push here. On iPhone, use an installed Home Screen web app where supported.';
  if (Notification.permission === 'denied')
    return 'Notifications are blocked in browser settings. We will not ask again automatically.';
  if (Notification.permission === 'granted')
    return 'Browser permission is allowed. Mileway push delivery still requires server setup; permission alone does not enable ride alerts.';
  return 'Push delivery is not configured yet. Ride updates are available on the open tracking page. No notification permission is requested.';
}
export function addNotificationSettings(root) {
  const section = document.createElement('details');
  section.className = 'notification-settings';
  const title = document.createElement('summary');
  title.textContent = 'Ride notifications';
  const status = document.createElement('p');
  status.textContent = notificationStatus({
    navigator,
    Notification: window.Notification,
    secure: window.isSecureContext,
  });
  section.append(title, status);
  root.append(section);
}
