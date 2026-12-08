import { pool } from '../db.js';
import { getEffectivePlan } from '../config/plans.js';
import {
  notifyCustomerNotification,
  notifyQueueUpdate,
  notifyTokenStatus,
} from '../socket.js';
import { sendPushForCustomerNotification } from './pushNotifications.js';

export function computeWaitTimes(avgServiceTime, peopleAhead, currentlyServingCalledAt, nowMs = Date.now()) {
  const avgMins = Number(avgServiceTime) > 0 ? Number(avgServiceTime) : 5;
  const avgSeconds = avgMins * 60;
  const ahead = Math.max(0, Number(peopleAhead) || 0);

  let remainingCurrentSeconds = 0;
  if (currentlyServingCalledAt) {
    const calledMs = new Date(currentlyServingCalledAt).getTime();
    const elapsedSeconds = Math.max(0, Math.floor((nowMs - calledMs) / 1000));
    remainingCurrentSeconds = Math.max(0, avgSeconds - elapsedSeconds);
  }

  const totalWaitSeconds = remainingCurrentSeconds + ahead * avgSeconds;
  const remainingCurrentMinutes = Math.ceil(remainingCurrentSeconds / 60);
  const totalWaitMinutes = Math.ceil(totalWaitSeconds / 60);
  const estimatedWaitUntil = new Date(nowMs + totalWaitSeconds * 1000);

  return {
    remainingCurrentSeconds,
    remainingCurrentMinutes,
    totalWaitSeconds,
    totalWaitMinutes,
    estimatedWaitUntil,
  };
}

export function formatPublicNotification(row) {
  return {
    id: row.id,
    tokenId: row.token_id,
    queueId: row.queue_id,
    type: row.type,
    title: row.title,
    message: row.message,
    isRead: Boolean(row.is_read),
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

/**
 * Inserts a customer notification atomically with (token_id, dedupe_key) uniqueness
 * so Socket.IO retries or page refreshes never create duplicate notifications.
 */
export async function createCustomerNotification({
  client = pool,
  tokenId,
  queueId,
  businessId,
  type,
  title,
  message,
  dedupeKey,
  emitSocket = true,
}) {
  const { rows } = await client.query(
    `INSERT INTO customer_notifications (token_id, queue_id, business_id, type, title, message, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (token_id, dedupe_key) DO NOTHING
     RETURNING *`,
    [tokenId, queueId, businessId, type, title, message, dedupeKey]
  );

  if (!rows[0]) {
    return null;
  }

  const formatted = formatPublicNotification(rows[0]);
  if (emitSocket) {
    notifyCustomerNotification(tokenId, formatted);
  }
  // Dispatch desktop push asynchronously to subscriptions scoped exclusively to this tokenId
  sendPushForCustomerNotification(formatted).catch(() => {});
  return formatted;
}

export async function notifyJoinNotifications({ token, queue, businessName, emitSocket = true }) {
  const n1 = await createCustomerNotification({
    tokenId: token.id,
    queueId: queue.id,
    businessId: queue.business_id,
    type: 'queue_joined',
    title: 'Queue Joined Successfully',
    message: `You have joined ${queue.name} at ${businessName}.`,
    dedupeKey: 'queue_joined',
    emitSocket,
  });

  const n2 = await createCustomerNotification({
    tokenId: token.id,
    queueId: queue.id,
    businessId: queue.business_id,
    type: 'token_confirmed',
    title: 'Token Confirmed',
    message: `Your token number ${token.token_number} has been generated and confirmed.`,
    dedupeKey: 'token_confirmed',
    emitSocket,
  });

  return [n1, n2].filter(Boolean);
}

export async function notifyTurnCalled({ token, queueName, counterName, isRecall = false }) {
  const iso = token.called_at ? new Date(token.called_at).toISOString() : new Date().toISOString();
  const dedupeKey = `${isRecall ? 'turn_recalled' : 'turn_called'}_${iso}`;
  return createCustomerNotification({
    tokenId: token.id,
    queueId: token.queue_id,
    businessId: token.business_id,
    type: 'turn_called',
    title: isRecall ? 'Your Token Was Recalled!' : 'Your Turn Has Been Called!',
    message: `Token ${token.token_number} is called for ${queueName}. Please proceed to ${counterName}.`,
    dedupeKey,
  });
}

export async function notifyTokenSkipped({ token, queueName }) {
  const iso = token.updated_at ? new Date(token.updated_at).toISOString() : new Date().toISOString();
  return createCustomerNotification({
    tokenId: token.id,
    queueId: token.queue_id,
    businessId: token.business_id,
    type: 'token_skipped',
    title: 'Token Skipped',
    message: `Your token ${token.token_number} in ${queueName} was skipped. Please contact counter staff.`,
    dedupeKey: `token_skipped_${iso}`,
  });
}

export async function notifyTokenCancelled({ token, queueName }) {
  return createCustomerNotification({
    tokenId: token.id,
    queueId: token.queue_id,
    businessId: token.business_id,
    type: 'token_cancelled',
    title: 'Token Cancelled',
    message: `Your token ${token.token_number} in ${queueName} has been cancelled.`,
    dedupeKey: 'token_cancelled',
  });
}

export async function notifyServiceCompleted({ token, queueName }) {
  const iso = token.completed_at ? new Date(token.completed_at).toISOString() : new Date().toISOString();
  return createCustomerNotification({
    tokenId: token.id,
    queueId: token.queue_id,
    businessId: token.business_id,
    type: 'service_completed',
    title: 'Service Completed',
    message: `Your visit for token ${token.token_number} at ${queueName} is complete. Thank you!`,
    dedupeKey: `service_completed_${iso}`,
  });
}

export async function notifyQueueStatusChange({
  queueId,
  businessId,
  queueName,
  businessName,
  previousStatus,
  newStatus,
  updatedAt,
  effectivePlan,
}) {
  if (!newStatus || previousStatus === newStatus) return [];

  const ts = updatedAt ? new Date(updatedAt).toISOString() : new Date().toISOString();
  let type = null;
  let title = '';
  let message = '';

  if (newStatus === 'closed') {
    // Available on all plans
    type = 'queue_closed';
    title = 'Queue Closed';
    message = `${queueName} at ${businessName} is now closed.`;
  } else if (effectivePlan?.id === 'pro' || effectivePlan?.id === 'premium') {
    if (newStatus === 'paused') {
      type = 'queue_paused';
      title = 'Queue Temporarily Paused';
      message = `${queueName} is temporarily paused. Your token place is preserved.`;
    } else if (newStatus === 'active' && previousStatus === 'paused') {
      type = 'queue_resumed';
      title = 'Queue Resumed';
      message = `${queueName} has resumed serving customers.`;
    }
  }

  if (!type) return [];

  const { rows: waitingTokens } = await pool.query(
    "SELECT id FROM queue_tokens WHERE queue_id = $1 AND status = 'waiting'",
    [queueId]
  );

  const created = [];
  for (const wt of waitingTokens) {
    const notif = await createCustomerNotification({
      tokenId: wt.id,
      queueId,
      businessId,
      type,
      title,
      message,
      dedupeKey: `${type}_${ts}`,
    });
    if (notif) created.push(notif);
  }
  return created;
}

/**
 * Recalculates estimated_wait_until for all waiting tokens in a queue based on actual
 * serving timestamps and queue state, persists to PostgreSQL, emits real-time updates
 * to each token's dedicated Socket.IO room, and triggers Pro/Premium approaching notifications.
 */
export async function recalculateQueueAndNotify(queueId) {
  const queueRes = await pool.query(
    `SELECT q.id, q.business_id, q.branch_id, q.name, q.avg_service_time, q.status,
            b.name AS business_name, b.subscription_plan, b.subscription_status
     FROM queues q
     JOIN businesses b ON b.id = q.business_id
     WHERE q.id = $1`,
    [queueId]
  );

  if (!queueRes.rows[0]) return;
  const q = queueRes.rows[0];
  const effectivePlan = getEffectivePlan(q.subscription_plan, q.subscription_status);

  const [servingRes, waitingRes] = await Promise.all([
    pool.query(
      `SELECT token_number, counter_name, called_at
       FROM queue_tokens
       WHERE queue_id = $1 AND status = 'serving'
       ORDER BY called_at DESC
       LIMIT 1`,
      [queueId]
    ),
    pool.query(
      `SELECT id, token_number, sequence_number, status
       FROM queue_tokens
       WHERE queue_id = $1 AND status = 'waiting'
       ORDER BY sequence_number ASC`,
      [queueId]
    ),
  ]);

  const serving = servingRes.rows[0] || null;
  const currentlyServing = serving?.token_number || null;
  const currentServingCounter = serving?.counter_name || null;
  const currentlyServingCalledAt = serving?.called_at || null;
  const nowMs = Date.now();
  const serverNow = new Date(nowMs).toISOString();

  for (let i = 0; i < waitingRes.rows.length; i++) {
    const t = waitingRes.rows[i];
    const calc = computeWaitTimes(q.avg_service_time, i, currentlyServingCalledAt, nowMs);
    const waitUntilIso = calc.estimatedWaitUntil.toISOString();

    await pool.query(
      'UPDATE queue_tokens SET estimated_wait_until = $1 WHERE id = $2',
      [calc.estimatedWaitUntil, t.id]
    );

    // Pro & Premium: notify customers when their turn is approaching
    if (q.status === 'active' && (effectivePlan.id === 'pro' || effectivePlan.id === 'premium')) {
      if (i === 1) {
        await createCustomerNotification({
          tokenId: t.id,
          queueId,
          businessId: q.business_id,
          type: 'turn_approaching',
          title: 'Your Turn Is Approaching',
          message: `Get ready! Only 1 customer is ahead of your token ${t.token_number} in ${q.name}.`,
          dedupeKey: 'turn_approaching',
        });
      } else if (i === 0) {
        const firstAlert = await createCustomerNotification({
          tokenId: t.id,
          queueId,
          businessId: q.business_id,
          type: 'turn_approaching',
          title: 'Your Turn Is Approaching',
          message: `Get ready! You are next in line for ${q.name}.`,
          dedupeKey: 'turn_approaching',
        });

        // Premium: send an additional next-in-line priority alert if turn_approaching was already sent at position 1
        if (effectivePlan.id === 'premium' && !firstAlert) {
          await createCustomerNotification({
            tokenId: t.id,
            queueId,
            businessId: q.business_id,
            type: 'next_in_line',
            title: 'You Are Next In Line!',
            message: `Priority Alert: Token ${t.token_number} is next to be called at ${q.name}.`,
            dedupeKey: 'next_in_line',
          });
        }
      }
    }

    // Emit token-specific live countdown update to only that customer's room
    notifyTokenStatus(
      t.id,
      null,
      null,
      {
        id: t.id,
        status: t.status,
        peopleAhead: i,
        estimatedWaitMinutes: calc.totalWaitMinutes,
        estimatedWaitUntil: waitUntilIso,
        currentlyServing,
        currentServingCounter,
        currentlyServingCalledAt,
        remainingCurrentServiceMinutes: calc.remainingCurrentMinutes,
        queueStatus: q.status,
        serverNow,
        action: 'wait:recalculated',
      },
      null
    );
  }

  // Broadcast privacy-safe queue summary to public/staff/owner rooms
  notifyQueueUpdate(
    q.business_id,
    queueId,
    {
      action: 'queue:recalculated',
      queueStatus: q.status,
      currentlyServingToken: currentlyServing,
    },
    q.branch_id
  );
}
