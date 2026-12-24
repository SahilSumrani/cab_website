import * as webpush from 'web-push';

const publicKey = process.env.VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT;
export const pushConfigured = Boolean(publicKey && privateKey && subject);
if (pushConfigured) webpush.setVapidDetails(subject, publicKey, privateKey);
export const pushPublicKey = pushConfigured ? publicKey : undefined;

export async function sendRidePush(q, rideId, status) {
  if (!pushConfigured) return;
  const result = await q(
    'SELECT p.id,p.subscription FROM push_subscriptions p JOIN rides r ON r.customer_id=p.user_id WHERE r.id=$1',
    [rideId],
  );
  const payload = JSON.stringify({
    title: 'Mileway ride update',
    body: status.replaceAll('_', ' '),
    url: '/track/?ride=' + encodeURIComponent(rideId),
  });
  await Promise.allSettled(
    result.rows.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, payload, { TTL: 300 });
      } catch (error) {
        if ([404, 410].includes(error.statusCode))
          await q('DELETE FROM push_subscriptions WHERE id=$1', [row.id]);
        else console.error('Push delivery failed:', error.statusCode || error.name);
      }
    }),
  );
}
