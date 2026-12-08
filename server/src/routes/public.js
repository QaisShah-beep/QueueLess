import { Router } from 'express';
import { pool } from '../db.js';
import { notifyQueueUpdate, notifyTokenStatus } from '../socket.js';
import { getEffectivePlan } from '../config/plans.js';
import {
  computeWaitTimes,
  formatPublicNotification,
  notifyJoinNotifications,
  notifyTokenCancelled,
  recalculateQueueAndNotify,
} from '../services/notifications.js';
import {
  getPushSubscriptionStatus,
  getVapidPublicKey,
  isPushConfigured,
  removePushSubscription,
  savePushSubscription,
  validatePushSubscriptionPayload,
} from '../services/pushNotifications.js';

const router = Router();

// GET /api/public/queue/:id - get public queue details
router.get('/queue/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    const queueRes = await pool.query(
      `SELECT
         q.id, q.business_id, q.name, q.prefix, q.description, q.avg_service_time, q.status,
         b.name AS business_name, b.phone AS business_phone, b.address AS business_address, b.account_status,
         COUNT(t.id) FILTER (WHERE t.status = 'waiting') AS waiting_count
       FROM queues q
       JOIN businesses b ON b.id = q.business_id
       LEFT JOIN queue_tokens t ON t.queue_id = q.id
       WHERE q.id = $1
       GROUP BY q.id, q.business_id, b.name, b.phone, b.address, b.account_status`,
      [id]
    );

    if (!queueRes.rows[0]) {
      return res.status(404).json({ message: 'Queue not found.' });
    }

    const q = queueRes.rows[0];
    const waitingCount = parseInt(q.waiting_count, 10) || 0;

    // Fetch currently serving customer with actual called_at timestamp
    const servingRes = await pool.query(
      `SELECT token_number, counter_name, called_at
       FROM queue_tokens
       WHERE queue_id = $1 AND status = 'serving'
       ORDER BY called_at DESC
       LIMIT 1`,
      [id]
    );
    const serving = servingRes.rows[0];
    const currentlyServingToken = serving?.token_number || null;
    const currentServingCounter = serving?.counter_name || null;
    const currentlyServingCalledAt = serving?.called_at || null;

    // Calculate wait time: remaining time of current + (waitingCount * avg)
    const waitCalc = computeWaitTimes(q.avg_service_time, waitingCount, currentlyServingCalledAt);

    // Fetch business plan to check daily token limits (resets at 12:00 AM PKT)
    const bizPlanRes = await pool.query(
      `SELECT b.subscription_plan, b.subscription_status,
              COUNT(t.id) FILTER (
                WHERE (t.created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
              ) AS tokens_today
       FROM businesses b
       LEFT JOIN queue_tokens t ON t.business_id = b.id
       WHERE b.id = $1
       GROUP BY b.id, b.subscription_plan, b.subscription_status`,
      [q.business_id]
    );
    const bizPlan = getEffectivePlan(
      bizPlanRes.rows[0]?.subscription_plan,
      bizPlanRes.rows[0]?.subscription_status
    );
    const tokensToday = parseInt(bizPlanRes.rows[0]?.tokens_today, 10) || 0;
    const isTokenLimitReached = tokensToday >= bizPlan.maxTokensPerDay;

    res.json({
      queue: {
        id: q.id,
        name: q.name,
        prefix: q.prefix,
        description: q.description || '',
        avgServiceTime: q.avg_service_time,
        status: q.status,
        businessName: q.business_name,
        businessPhone: q.business_phone || '',
        businessAddress: q.business_address || '',
        businessSuspended: q.account_status === 'suspended',
        waitingCount,
        currentlyServingToken,
        currentServingCounter,
        currentlyServingCalledAt,
        remainingCurrentServiceMinutes: waitCalc.remainingCurrentMinutes,
        estimatedWaitMinutes: waitCalc.totalWaitMinutes,
        estimatedWaitUntil: waitCalc.estimatedWaitUntil.toISOString(),
        tokensToday,
        maxTokensPerDay: bizPlan.maxTokensPerDay,
        tokensRemainingToday: Math.max(0, bizPlan.maxTokensPerDay - tokensToday),
        isTokenLimitReached,
        tokenLimitMessage: isTokenLimitReached
          ? `This business has reached its daily limit of ${bizPlan.maxTokensPerDay} tokens on the ${bizPlan.name} plan. Limit resets at 12:00 AM Pakistan time.`
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/public/queue/:id/join - Customer joins queue (Sequential & Safe concurrency)
router.post('/queue/:id/join', async (req, res, next) => {
  const { id } = req.params;
  const { customerName, customerPhone, customerEmail, notes, pushSubscription } = req.body || {};

  if (!customerName?.trim()) {
    return res.status(400).json({ message: 'Please enter your name to join the queue.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check queue status with row lock
    const queueCheck = await client.query(
      `SELECT id, business_id, branch_id, name, prefix, avg_service_time, status, current_sequence
       FROM queues
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (!queueCheck.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Queue not found.' });
    }

    const q = queueCheck.rows[0];
    if (q.status === 'closed') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'This queue is currently closed and not accepting new customers.' });
    }
    if (q.status === 'paused') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'This queue is temporarily paused. Please check back shortly.' });
    }

    // Check daily token limit and account status for this business (resets daily at 12:00 AM PKT)
    const bizRes = await client.query(
      'SELECT subscription_plan, subscription_status, account_status, name FROM businesses WHERE id = $1',
      [q.business_id]
    );
    if (bizRes.rows[0]?.account_status === 'suspended') {
      await client.query('ROLLBACK');
      return res.status(403).json({
        code: 'BUSINESS_SUSPENDED',
        message: 'This business is currently unavailable and not accepting new queue tokens.',
      });
    }
    const plan = getEffectivePlan(bizRes.rows[0]?.subscription_plan, bizRes.rows[0]?.subscription_status);
    const businessName = bizRes.rows[0]?.name || 'QueueLess Business';

    const tokenCountRes = await client.query(
      `SELECT COUNT(*) AS count
       FROM queue_tokens
       WHERE business_id = $1
         AND (created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date`,
      [q.business_id]
    );
    const tokensToday = parseInt(tokenCountRes.rows[0].count, 10) || 0;

    if (tokensToday >= plan.maxTokensPerDay) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        message: `This business has reached its daily limit of ${plan.maxTokensPerDay} tokens on the ${plan.name} plan. Daily token limit resets at 12:00 AM Pakistan time. Please contact the business or try again tomorrow.`,
        code: 'LIMIT_EXCEEDED',
        limitType: 'tokens',
        currentCount: tokensToday,
        maxTokens: plan.maxTokensPerDay,
      });
    }

    // Atomic increment sequence
    const nextSeq = q.current_sequence + 1;
    await client.query(
      `UPDATE queues
       SET current_sequence = $1, updated_at = now()
       WHERE id = $2`,
      [nextSeq, id]
    );

    // Format token e.g. "A-001"
    const tokenNumber = `${q.prefix}-${String(nextSeq).padStart(3, '0')}`;

    // Count people ahead in waiting status
    const aheadRes = await client.query(
      `SELECT COUNT(*) AS ahead_count
       FROM queue_tokens
       WHERE queue_id = $1 AND status = 'waiting'`,
      [id]
    );
    const peopleAhead = parseInt(aheadRes.rows[0].ahead_count, 10) || 0;

    // Currently serving token with actual called_at timestamp
    const servingRes = await client.query(
      `SELECT token_number, counter_name, called_at
       FROM queue_tokens
       WHERE queue_id = $1 AND status = 'serving'
       ORDER BY called_at DESC
       LIMIT 1`,
      [id]
    );
    const serving = servingRes.rows[0];
    const currentlyServing = serving?.token_number || null;
    const currentServingCounter = serving?.counter_name || null;
    const currentlyServingCalledAt = serving?.called_at || null;

    const nowMs = Date.now();
    const waitCalc = computeWaitTimes(q.avg_service_time, peopleAhead, currentlyServingCalledAt, nowMs);

    // Insert new token with persisted estimated_wait_until timestamp
    const tokenInsert = await client.query(
      `INSERT INTO queue_tokens (
         queue_id, business_id, token_number, sequence_number,
         customer_name, customer_phone, customer_email, notes, status, estimated_wait_until
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'waiting', $9)
       RETURNING *`,
      [
        id,
        q.business_id,
        tokenNumber,
        nextSeq,
        customerName.trim(),
        customerPhone?.trim() || null,
        customerEmail?.trim() || null,
        notes?.trim() || null,
        waitCalc.estimatedWaitUntil,
      ]
    );

    const token = tokenInsert.rows[0];
    await client.query('COMMIT');

    // If customer already granted browser push permission prior to joining, link subscription immediately
    if (validatePushSubscriptionPayload(pushSubscription)) {
      await savePushSubscription({
        tokenId: token.id,
        subscription: pushSubscription,
        userAgent: req.headers['user-agent'],
      }).catch(() => {});
    }

    // Create join + token confirmation notifications (and approaching alert if Pro/Premium & peopleAhead <= 1)
    await notifyJoinNotifications({ token, queue: q, businessName, emitSocket: true });
    await recalculateQueueAndNotify(id);

    notifyQueueUpdate(
      q.business_id,
      id,
      {
        action: 'token:created',
        token: {
          id: token.id,
          tokenNumber: token.token_number,
          status: token.status,
        },
      },
      q.branch_id
    );

    res.status(201).json({
      message: 'You have joined the queue successfully!',
      serverNow: new Date(nowMs).toISOString(),
      token: {
        id: token.id,
        tokenNumber: token.token_number,
        sequenceNumber: token.sequence_number,
        customerName: token.customer_name,
        status: token.status,
        estimatedWaitUntil: waitCalc.estimatedWaitUntil.toISOString(),
        createdAt: token.created_at,
      },
      queue: {
        id: q.id,
        name: q.name,
        avgServiceTime: q.avg_service_time,
      },
      peopleAhead,
      estimatedWaitMinutes: waitCalc.totalWaitMinutes,
      estimatedWaitUntil: waitCalc.estimatedWaitUntil.toISOString(),
      currentlyServing,
      currentServingCounter,
      currentlyServingCalledAt,
      remainingCurrentServiceMinutes: waitCalc.remainingCurrentMinutes,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// GET /api/public/token/:tokenId - Live queue tracking page with persisted countdown target & notifications
router.get('/token/:tokenId', async (req, res, next) => {
  try {
    const { tokenId } = req.params;

    const tokenRes = await pool.query(
      `SELECT
         t.*,
         q.name AS queue_name,
         q.avg_service_time,
         q.status AS queue_status,
         b.id AS business_id,
         b.name AS business_name,
         b.phone AS business_phone,
         b.address AS business_address,
         b.subscription_plan,
         b.subscription_status
       FROM queue_tokens t
       JOIN queues q ON q.id = t.queue_id
       JOIN businesses b ON b.id = t.business_id
       WHERE t.id = $1`,
      [tokenId]
    );

    if (!tokenRes.rows[0]) {
      return res.status(404).json({ message: 'Token not found.' });
    }

    const t = tokenRes.rows[0];
    const effectivePlan = getEffectivePlan(t.subscription_plan, t.subscription_status);

    // Count people ahead
    let peopleAhead = 0;
    if (t.status === 'waiting') {
      const aheadRes = await pool.query(
        `SELECT COUNT(*) AS ahead_count
         FROM queue_tokens
         WHERE queue_id = $1 AND status = 'waiting' AND sequence_number < $2`,
        [t.queue_id, t.sequence_number]
      );
      peopleAhead = parseInt(aheadRes.rows[0].ahead_count, 10) || 0;
    }

    // Currently serving token with actual called_at timestamp
    const servingRes = await pool.query(
      `SELECT token_number, counter_name, called_at
       FROM queue_tokens
       WHERE queue_id = $1 AND status = 'serving'
       ORDER BY called_at DESC
       LIMIT 1`,
      [t.queue_id]
    );
    const serving = servingRes.rows[0];
    const currentlyServing = serving?.token_number || null;
    const currentServingCounter = serving?.counter_name || null;
    const currentlyServingCalledAt = serving?.called_at || null;

    const nowMs = Date.now();
    let estimatedWaitMinutes = 0;
    let remainingCurrentServiceMinutes = 0;
    let estimatedWaitUntil = t.estimated_wait_until ? new Date(t.estimated_wait_until) : null;

    if (t.status === 'waiting') {
      if (!estimatedWaitUntil) {
        // Backfill once for legacy tokens created before Module 8 so countdown never resets on refresh
        const calc = computeWaitTimes(t.avg_service_time, peopleAhead, currentlyServingCalledAt, nowMs);
        estimatedWaitUntil = calc.estimatedWaitUntil;
        await pool.query('UPDATE queue_tokens SET estimated_wait_until = $1 WHERE id = $2', [
          estimatedWaitUntil,
          t.id,
        ]);
        remainingCurrentServiceMinutes = calc.remainingCurrentMinutes;
        estimatedWaitMinutes = calc.totalWaitMinutes;
      } else {
        const diffSecs = Math.max(0, Math.ceil((estimatedWaitUntil.getTime() - nowMs) / 1000));
        estimatedWaitMinutes = Math.ceil(diffSecs / 60);
        if (currentlyServingCalledAt) {
          const avgSecs = (Number(t.avg_service_time) || 5) * 60;
          const elapsedSecs = Math.max(0, Math.floor((nowMs - new Date(currentlyServingCalledAt).getTime()) / 1000));
          remainingCurrentServiceMinutes = Math.ceil(Math.max(0, avgSecs - elapsedSecs) / 60);
        }
      }
    }

    // Load customer notification history for this specific token only
    const notifRes = await pool.query(
      `SELECT *
       FROM customer_notifications
       WHERE token_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [tokenId]
    );
    const notifications = notifRes.rows.map(formatPublicNotification);
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    res.json({
      serverNow: new Date(nowMs).toISOString(),
      token: {
        id: t.id,
        tokenNumber: t.token_number,
        sequenceNumber: t.sequence_number,
        customerName: t.customer_name,
        customerPhone: t.customer_phone,
        status: t.status,
        counterName: t.counter_name,
        notes: t.notes,
        calledAt: t.called_at,
        completedAt: t.completed_at,
        estimatedWaitUntil: estimatedWaitUntil ? estimatedWaitUntil.toISOString() : null,
        createdAt: t.created_at,
      },
      queue: {
        id: t.queue_id,
        name: t.queue_name,
        avgServiceTime: t.avg_service_time,
        status: t.queue_status,
      },
      business: {
        id: t.business_id,
        name: t.business_name,
        phone: t.business_phone || '',
        address: t.business_address || '',
      },
      peopleAhead,
      estimatedWaitMinutes,
      estimatedWaitUntil: estimatedWaitUntil ? estimatedWaitUntil.toISOString() : null,
      currentlyServing,
      currentServingCounter,
      currentlyServingCalledAt,
      remainingCurrentServiceMinutes,
      notifications,
      unreadCount,
      planCapabilities: {
        planId: effectivePlan.id,
        planName: effectivePlan.name,
        turnApproachingNotifications: effectivePlan.id === 'pro' || effectivePlan.id === 'premium',
        priorityAlerts: effectivePlan.id === 'premium',
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/public/token/:tokenId/notifications - Fetch notifications scoped strictly to tokenId
router.get('/token/:tokenId/notifications', async (req, res, next) => {
  try {
    const { tokenId } = req.params;
    const { rows } = await pool.query(
      `SELECT *
       FROM customer_notifications
       WHERE token_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [tokenId]
    );
    const notifications = rows.map(formatPublicNotification);
    res.json({
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/public/token/:tokenId/notifications/:notificationId/read - Mark single notification read
router.patch('/token/:tokenId/notifications/:notificationId/read', async (req, res, next) => {
  try {
    const { tokenId, notificationId } = req.params;
    const { rows } = await pool.query(
      `UPDATE customer_notifications
       SET is_read = true, read_at = COALESCE(read_at, now())
       WHERE id = $1 AND token_id = $2
       RETURNING *`,
      [notificationId, tokenId]
    );

    if (!rows[0]) {
      return res.status(404).json({ message: 'Notification not found for this token.' });
    }

    res.json({ notification: formatPublicNotification(rows[0]) });
  } catch (err) {
    next(err);
  }
});

// POST /api/public/token/:tokenId/notifications/read-all - Mark all notifications for this token read
router.post('/token/:tokenId/notifications/read-all', async (req, res, next) => {
  try {
    const { tokenId } = req.params;
    await pool.query(
      `UPDATE customer_notifications
       SET is_read = true, read_at = COALESCE(read_at, now())
       WHERE token_id = $1 AND is_read = false`,
      [tokenId]
    );
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/public/push/vapid-public-key - Public VAPID key for Web Push subscription
router.get('/push/vapid-public-key', (_req, res) => {
  res.json({
    enabled: isPushConfigured(),
    publicKey: getVapidPublicKey(),
  });
});

// GET /api/public/token/:tokenId/push-status - Check whether browser endpoint is subscribed for this token
router.get('/token/:tokenId/push-status', async (req, res, next) => {
  try {
    const { tokenId } = req.params;
    const endpoint = req.query.endpoint ? String(req.query.endpoint) : null;
    const status = await getPushSubscriptionStatus({ tokenId, endpoint });
    res.json(status);
  } catch (err) {
    next(err);
  }
});

// POST /api/public/token/:tokenId/push-subscribe - Save customer push subscription scoped to tokenId
router.post('/token/:tokenId/push-subscribe', async (req, res, next) => {
  try {
    const { tokenId } = req.params;
    const { subscription } = req.body || {};

    if (!isPushConfigured()) {
      return res.status(503).json({ message: 'Desktop push notifications are not configured on the server.' });
    }

    const saved = await savePushSubscription({
      tokenId,
      subscription,
      userAgent: req.headers['user-agent'],
    });

    res.status(201).json({
      message: 'Desktop push notifications enabled for this token.',
      subscription: {
        id: saved.id,
        tokenId: saved.token_id,
        isActive: saved.is_active,
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ message: err.message });
    }
    next(err);
  }
});

// POST /api/public/token/:tokenId/push-unsubscribe - Remove push subscription for this tokenId
router.post('/token/:tokenId/push-unsubscribe', async (req, res, next) => {
  try {
    const { tokenId } = req.params;
    const { endpoint } = req.body || {};
    await removePushSubscription({ tokenId, endpoint: endpoint || null });
    res.json({ message: 'Desktop push notifications disabled for this token.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/public/token/:tokenId/cancel - Customer leaves queue
router.post('/token/:tokenId/cancel', async (req, res, next) => {
  try {
    const { tokenId } = req.params;

    const { rows } = await pool.query(
      `UPDATE queue_tokens
       SET status = 'cancelled', estimated_wait_until = NULL, updated_at = now()
       WHERE id = $1 AND status = 'waiting'
       RETURNING *`,
      [tokenId]
    );

    if (!rows[0]) {
      return res.status(400).json({ message: 'Token could not be cancelled or is not in waiting state.' });
    }

    const t = rows[0];
    const qInfoRes = await pool.query('SELECT name, branch_id FROM queues WHERE id = $1', [t.queue_id]);
    const queueName = qInfoRes.rows[0]?.name || 'Queue';
    const branchId = qInfoRes.rows[0]?.branch_id || null;

    await notifyTokenCancelled({ token: t, queueName });

    notifyTokenStatus(
      t.id,
      t.queue_id,
      t.business_id,
      {
        id: t.id,
        status: 'cancelled',
        updatedAt: t.updated_at,
        estimatedWaitUntil: null,
      },
      branchId
    );

    // Recalculate wait times and positions for all remaining waiting customers
    await recalculateQueueAndNotify(t.queue_id);

    res.json({ message: 'You have left the queue.', token: rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;
