import { setVapidDetails, sendNotification } from 'web-push';
import { pool } from '../db.js';

let vapidConfigured = false;
let sendPushFn = sendNotification;

export function setPushSender(fn) {
  sendPushFn = fn || sendNotification;
}

function ensureVapidConfigured() {
  if (vapidConfigured) return true;

  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@queueless.pk';

  if (
    !publicKey ||
    !privateKey ||
    publicKey === 'replace-with-vapid-public-key' ||
    privateKey === 'replace-with-vapid-private-key'
  ) {
    return false;
  }

  try {
    setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error('Failed to configure VAPID details:', err.message);
    return false;
  }
}

export function isPushConfigured() {
  return ensureVapidConfigured();
}

export function getVapidPublicKey() {
  return ensureVapidConfigured() ? process.env.VAPID_PUBLIC_KEY.trim() : null;
}

export function validatePushSubscriptionPayload(sub) {
  if (!sub || typeof sub !== 'object') return false;
  if (!sub.endpoint || typeof sub.endpoint !== 'string') return false;
  if (!sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string') {
    return false;
  }
  return sub.endpoint.startsWith('https://') || sub.endpoint.startsWith('http://');
}

export async function savePushSubscription({ tokenId, subscription, userAgent = null }) {
  if (!validatePushSubscriptionPayload(subscription)) {
    throw Object.assign(new Error('Invalid browser push subscription payload.'), { status: 400 });
  }

  const tokenRes = await pool.query(
    'SELECT id, queue_id, business_id FROM queue_tokens WHERE id = $1',
    [tokenId]
  );
  if (!tokenRes.rows[0]) {
    throw Object.assign(new Error('Token not found.'), { status: 404 });
  }

  const t = tokenRes.rows[0];
  const { rows } = await pool.query(
    `INSERT INTO push_subscriptions (token_id, queue_id, business_id, endpoint, p256dh, auth, user_agent, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true, now())
     ON CONFLICT (token_id, endpoint)
     DO UPDATE SET
       p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth,
       user_agent = EXCLUDED.user_agent,
       is_active = true,
       updated_at = now()
     RETURNING id, token_id, queue_id, is_active, created_at, updated_at`,
    [
      t.id,
      t.queue_id,
      t.business_id,
      subscription.endpoint,
      subscription.keys.p256dh,
      subscription.keys.auth,
      userAgent ? String(userAgent).slice(0, 300) : null,
    ]
  );

  return rows[0];
}

export async function removePushSubscription({ tokenId, endpoint }) {
  if (!endpoint) {
    await pool.query('DELETE FROM push_subscriptions WHERE token_id = $1', [tokenId]);
    return;
  }
  await pool.query('DELETE FROM push_subscriptions WHERE token_id = $1 AND endpoint = $2', [
    tokenId,
    endpoint,
  ]);
}

export async function getPushSubscriptionStatus({ tokenId, endpoint }) {
  if (!endpoint) {
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM push_subscriptions WHERE token_id = $1 AND is_active = true',
      [tokenId]
    );
    return { subscribed: (rows[0]?.count || 0) > 0 };
  }
  const { rows } = await pool.query(
    'SELECT id FROM push_subscriptions WHERE token_id = $1 AND endpoint = $2 AND is_active = true LIMIT 1',
    [tokenId, endpoint]
  );
  return { subscribed: Boolean(rows[0]) };
}

/**
 * Sends a Web Push notification solely to active subscriptions linked to `notification.tokenId`.
 * Automatically removes expired/invalid subscriptions (HTTP 404 / 410).
 */
export async function sendPushForCustomerNotification(notification) {
  if (!notification?.tokenId || !ensureVapidConfigured()) {
    return { sent: 0, skipped: true };
  }

  const { rows: subscriptions } = await pool.query(
    `SELECT id, endpoint, p256dh, auth
     FROM push_subscriptions
     WHERE token_id = $1 AND is_active = true`,
    [notification.tokenId]
  );

  if (subscriptions.length === 0) {
    return { sent: 0 };
  }

  const payload = JSON.stringify({
    notificationId: notification.id,
    tokenId: notification.tokenId,
    queueId: notification.queueId,
    type: notification.type,
    title: notification.title,
    body: notification.message,
    tag: `queueless-${notification.tokenId}-${notification.id}`,
    url: `/token/${notification.tokenId}`,
    requireInteraction: ['turn_called', 'next_in_line', 'turn_approaching'].includes(notification.type),
    timestamp: notification.createdAt
      ? new Date(notification.createdAt).getTime()
      : Date.now(),
  });

  let sentCount = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendPushFn(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { TTL: 60 * 60 }
        );
        sentCount += 1;
      } catch (err) {
        const statusCode = err?.statusCode;
        // 404 Not Found or 410 Gone means the push subscription has expired or was revoked
        if (statusCode === 404 || statusCode === 410) {
          await pool
            .query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id])
            .catch(() => {});
        } else {
          console.error(
            `Web Push delivery error for token ${notification.tokenId}:`,
            statusCode || err.message
          );
        }
      }
    })
  );

  return { sent: sentCount };
}
