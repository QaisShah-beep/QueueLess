import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notifyQueueUpdate, notifyTokenStatus } from '../socket.js';
import { getEffectivePlan } from '../config/plans.js';
import {
  computeWaitTimes,
  notifyJoinNotifications,
  notifyServiceCompleted,
  notifyTokenCancelled,
  notifyTokenSkipped,
  notifyTurnCalled,
  recalculateQueueAndNotify,
} from '../services/notifications.js';

const router = Router();

function checkStaffAccess(user, queueId, permissionKey) {
  if (user.role === 'owner') return null;

  if (!user.assignedQueueIds.includes(queueId)) {
    return {
      status: 403,
      message: 'You are not assigned to this counter or branch.',
    };
  }

  if (permissionKey && !user.permissions?.[permissionKey]) {
    return {
      status: 403,
      message: 'You do not have permission to perform this queue operation.',
    };
  }

  return null;
}

// POST /api/tokens/:queueId/call-next - Call next customer in queue
router.post('/:queueId/call-next', requireAuth, async (req, res, next) => {
  const { queueId } = req.params;
  const { counterName, autoFinishCurrent } = req.body || {};
  const businessId = req.user.businessId;

  const accessError = checkStaffAccess(req.user, queueId, 'canCallNext');
  if (accessError) {
    return res.status(accessError.status).json({ message: accessError.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify queue belongs to user's business
    const queueCheck = await client.query(
      'SELECT id, branch_id, name, avg_service_time FROM queues WHERE id = $1 AND business_id = $2',
      [queueId, businessId]
    );

    if (!queueCheck.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Queue not found or unauthorized.' });
    }

    const qRow = queueCheck.rows[0];
    let completedPrevious = [];

    // If autoFinishCurrent is true, complete any token currently being served by this staff member
    if (autoFinishCurrent) {
      const doneRes = await client.query(
        `UPDATE queue_tokens
         SET status = 'completed', completed_at = now(), estimated_wait_until = NULL, updated_at = now()
         WHERE queue_id = $1 AND status = 'serving' AND served_by = $2
         RETURNING *`,
        [queueId, req.user.id]
      );
      completedPrevious = doneRes.rows;
    }

    // Select the next waiting customer (FIFO: lowest sequence_number)
    const nextTokenRes = await client.query(
      `SELECT * FROM queue_tokens
       WHERE queue_id = $1 AND status = 'waiting'
       ORDER BY sequence_number ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [queueId]
    );

    if (!nextTokenRes.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'No waiting customers in this queue.' });
    }

    const nextToken = nextTokenRes.rows[0];
    const assignedCounter =
      req.user.role === 'staff'
        ? req.user.assignedCounters?.find((c) => c.queueId === queueId)?.counterLabel
        : null;
    const finalCounter = assignedCounter || counterName?.trim() || 'Counter 1';

    // Update status to serving
    const updateRes = await client.query(
      `UPDATE queue_tokens
       SET status = 'serving', served_by = $1, counter_name = $2, called_at = now(), estimated_wait_until = NULL, updated_at = now()
       WHERE id = $3
       RETURNING *`,
      [req.user.id, finalCounter, nextToken.id]
    );

    const calledToken = updateRes.rows[0];
    await client.query('COMMIT');

    // Notify completed previous customer(s) & newly called customer
    for (const prevTok of completedPrevious) {
      await notifyServiceCompleted({ token: prevTok, queueName: qRow.name });
      notifyTokenStatus(
        prevTok.id,
        queueId,
        businessId,
        {
          id: prevTok.id,
          status: 'completed',
          completedAt: prevTok.completed_at,
          estimatedWaitUntil: null,
          action: 'completed',
        },
        qRow.branch_id
      );
    }

    await notifyTurnCalled({
      token: calledToken,
      queueName: qRow.name,
      counterName: finalCounter,
      isRecall: false,
    });

    notifyTokenStatus(
      calledToken.id,
      queueId,
      businessId,
      {
        id: calledToken.id,
        tokenNumber: calledToken.token_number,
        customerName: calledToken.customer_name,
        status: 'serving',
        counterName: finalCounter,
        calledAt: calledToken.called_at,
        estimatedWaitUntil: null,
        action: 'called',
      },
      qRow.branch_id
    );

    // Recalculate estimated wait times and approaching alerts for all remaining waiting customers
    await recalculateQueueAndNotify(queueId);

    res.json({
      message: `Called ${calledToken.token_number} to ${finalCounter}`,
      token: {
        id: calledToken.id,
        tokenNumber: calledToken.token_number,
        sequenceNumber: calledToken.sequence_number,
        customerName: calledToken.customer_name,
        customerPhone: calledToken.customer_phone,
        status: calledToken.status,
        counterName: calledToken.counter_name,
        calledAt: calledToken.called_at,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// POST /api/tokens/:queueId/walk-in - Staff/Owner adds a walk-in customer (permission-checked)
router.post('/:queueId/walk-in', requireAuth, async (req, res, next) => {
  const { queueId } = req.params;
  const { customerName, customerPhone, notes } = req.body || {};
  const businessId = req.user.businessId;

  if (!customerName?.trim()) {
    return res.status(400).json({ message: 'Please enter the customer name.' });
  }

  const accessError = checkStaffAccess(req.user, queueId, 'canAddWalkIn');
  if (accessError) {
    return res.status(accessError.status).json({ message: accessError.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const queueCheck = await client.query(
      `SELECT id, business_id, branch_id, name, prefix, avg_service_time, status, current_sequence
       FROM queues
       WHERE id = $1 AND business_id = $2
       FOR UPDATE`,
      [queueId, businessId]
    );

    if (!queueCheck.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Queue not found.' });
    }

    const q = queueCheck.rows[0];
    if (q.status === 'closed') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'This queue is closed and not accepting new customers.' });
    }
    if (q.status === 'paused') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'This queue is paused.' });
    }

    const bizRes = await client.query(
      'SELECT name, subscription_plan, subscription_status FROM businesses WHERE id = $1',
      [businessId]
    );
    const plan = getEffectivePlan(bizRes.rows[0]?.subscription_plan, bizRes.rows[0]?.subscription_status);
    const businessName = bizRes.rows[0]?.name || 'QueueLess Business';

    const tokenCountRes = await client.query(
      `SELECT COUNT(*) AS count
       FROM queue_tokens
       WHERE business_id = $1
         AND (created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date`,
      [businessId]
    );
    const tokensToday = parseInt(tokenCountRes.rows[0].count, 10) || 0;

    if (tokensToday >= plan.maxTokensPerDay) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        code: 'LIMIT_EXCEEDED',
        message: `Daily limit of ${plan.maxTokensPerDay} tokens on the ${plan.name} plan reached. Resets at 12:00 AM PKT.`,
      });
    }

    const [aheadRes, servingRes] = await Promise.all([
      client.query(
        "SELECT COUNT(*) AS ahead_count FROM queue_tokens WHERE queue_id = $1 AND status = 'waiting'",
        [queueId]
      ),
      client.query(
        `SELECT called_at FROM queue_tokens WHERE queue_id = $1 AND status = 'serving' ORDER BY called_at DESC LIMIT 1`,
        [queueId]
      ),
    ]);
    const peopleAhead = parseInt(aheadRes.rows[0].ahead_count, 10) || 0;
    const waitCalc = computeWaitTimes(q.avg_service_time, peopleAhead, servingRes.rows[0]?.called_at || null);

    const nextSeq = q.current_sequence + 1;
    await client.query('UPDATE queues SET current_sequence = $1, updated_at = now() WHERE id = $2', [
      nextSeq,
      queueId,
    ]);

    const tokenNumber = `${q.prefix}-${String(nextSeq).padStart(3, '0')}`;
    const tokenInsert = await client.query(
      `INSERT INTO queue_tokens (
         queue_id, business_id, token_number, sequence_number,
         customer_name, customer_phone, notes, status, estimated_wait_until
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'waiting', $8)
       RETURNING *`,
      [
        queueId,
        businessId,
        tokenNumber,
        nextSeq,
        customerName.trim(),
        customerPhone?.trim() || null,
        notes?.trim() || 'Walk-in customer',
        waitCalc.estimatedWaitUntil,
      ]
    );

    const token = tokenInsert.rows[0];
    await client.query('COMMIT');

    await notifyJoinNotifications({ token, queue: q, businessName, emitSocket: true });
    await recalculateQueueAndNotify(queueId);

    notifyQueueUpdate(
      businessId,
      queueId,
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
      message: `Walk-in token ${token.token_number} created.`,
      token: {
        id: token.id,
        tokenNumber: token.token_number,
        sequenceNumber: token.sequence_number,
        customerName: token.customer_name,
        status: token.status,
        estimatedWaitUntil: waitCalc.estimatedWaitUntil.toISOString(),
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// POST /api/tokens/:tokenId/status - Update token status (Serving, Completed, Skipped, Cancelled, Waiting)
router.post('/:tokenId/status', requireAuth, async (req, res, next) => {
  const { tokenId } = req.params;
  const { status, counterName } = req.body || {};
  const businessId = req.user.businessId;

  const validStatuses = ['waiting', 'serving', 'completed', 'skipped', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
  }

  try {
    // Check token belongs to user's business and load queue info
    const checkRes = await pool.query(
      `SELECT t.*, q.branch_id, q.name AS queue_name
       FROM queue_tokens t
       JOIN queues q ON q.id = t.queue_id
       WHERE t.id = $1 AND t.business_id = $2`,
      [tokenId, businessId]
    );

    if (!checkRes.rows[0]) {
      return res.status(404).json({ message: 'Token not found or unauthorized.' });
    }

    const currentToken = checkRes.rows[0];

    let permKey = 'canCallNext';
    if (status === 'completed') permKey = 'canComplete';
    else if (status === 'skipped' || status === 'cancelled') permKey = 'canSkip';

    const accessError = checkStaffAccess(req.user, currentToken.queue_id, permKey);
    if (accessError) {
      return res.status(accessError.status).json({ message: accessError.message });
    }

    const finalCounter = counterName?.trim() || currentToken.counter_name || 'Counter 1';

    let updateQuery = '';
    let params = [];

    if (status === 'serving') {
      updateQuery = `
        UPDATE queue_tokens
        SET status = 'serving', served_by = $1, counter_name = $2, called_at = COALESCE(called_at, now()), estimated_wait_until = NULL, updated_at = now()
        WHERE id = $3 RETURNING *`;
      params = [req.user.id, finalCounter, tokenId];
    } else if (status === 'completed') {
      updateQuery = `
        UPDATE queue_tokens
        SET status = 'completed', served_by = COALESCE(served_by, $1), completed_at = now(), estimated_wait_until = NULL, updated_at = now()
        WHERE id = $2 RETURNING *`;
      params = [req.user.id, tokenId];
    } else if (status === 'skipped') {
      updateQuery = `
        UPDATE queue_tokens
        SET status = 'skipped', estimated_wait_until = NULL, updated_at = now()
        WHERE id = $1 RETURNING *`;
      params = [tokenId];
    } else if (status === 'cancelled') {
      updateQuery = `
        UPDATE queue_tokens
        SET status = 'cancelled', estimated_wait_until = NULL, updated_at = now()
        WHERE id = $1 RETURNING *`;
      params = [tokenId];
    } else {
      // Waiting (re-queued)
      updateQuery = `
        UPDATE queue_tokens
        SET status = 'waiting', counter_name = null, updated_at = now()
        WHERE id = $1 RETURNING *`;
      params = [tokenId];
    }

    const { rows } = await pool.query(updateQuery, params);
    const updated = rows[0];

    // Send appropriate customer in-app notification
    if (status === 'serving') {
      await notifyTurnCalled({
        token: updated,
        queueName: currentToken.queue_name,
        counterName: updated.counter_name || finalCounter,
      });
    } else if (status === 'completed') {
      await notifyServiceCompleted({ token: updated, queueName: currentToken.queue_name });
    } else if (status === 'skipped') {
      await notifyTokenSkipped({ token: updated, queueName: currentToken.queue_name });
    } else if (status === 'cancelled') {
      await notifyTokenCancelled({ token: updated, queueName: currentToken.queue_name });
    }

    notifyTokenStatus(
      updated.id,
      updated.queue_id,
      businessId,
      {
        id: updated.id,
        tokenNumber: updated.token_number,
        customerName: updated.customer_name,
        status: updated.status,
        counterName: updated.counter_name,
        calledAt: updated.called_at,
        completedAt: updated.completed_at,
        estimatedWaitUntil: null,
        action: status,
      },
      currentToken.branch_id
    );

    // Recalculate countdowns and approaching alerts across the queue
    await recalculateQueueAndNotify(updated.queue_id);

    res.json({
      message: `Token ${updated.token_number} updated to ${status}.`,
      token: updated,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/tokens/:tokenId/recall - Recall/re-announce a customer
router.post('/:tokenId/recall', requireAuth, async (req, res, next) => {
  const { tokenId } = req.params;
  const { counterName } = req.body || {};
  const businessId = req.user.businessId;

  try {
    const checkRes = await pool.query(
      `SELECT t.queue_id, q.branch_id, q.name AS queue_name
       FROM queue_tokens t
       JOIN queues q ON q.id = t.queue_id
       WHERE t.id = $1 AND t.business_id = $2`,
      [tokenId, businessId]
    );
    if (!checkRes.rows[0]) {
      return res.status(404).json({ message: 'Token not found or unauthorized.' });
    }

    const accessError = checkStaffAccess(req.user, checkRes.rows[0].queue_id, 'canRecall');
    if (accessError) {
      return res.status(accessError.status).json({ message: accessError.message });
    }

    const { rows } = await pool.query(
      `UPDATE queue_tokens
       SET status = 'serving', served_by = $1, counter_name = COALESCE($2, counter_name, 'Counter 1'), called_at = now(), estimated_wait_until = NULL, updated_at = now()
       WHERE id = $3 AND business_id = $4
       RETURNING *`,
      [req.user.id, counterName?.trim() || null, tokenId, businessId]
    );

    const t = rows[0];
    await notifyTurnCalled({
      token: t,
      queueName: checkRes.rows[0].queue_name,
      counterName: t.counter_name,
      isRecall: true,
    });

    notifyTokenStatus(
      t.id,
      t.queue_id,
      businessId,
      {
        id: t.id,
        tokenNumber: t.token_number,
        customerName: t.customer_name,
        status: 'serving',
        counterName: t.counter_name,
        calledAt: t.called_at,
        estimatedWaitUntil: null,
        action: 'recalled',
      },
      checkRes.rows[0].branch_id
    );

    await recalculateQueueAndNotify(t.queue_id);

    res.json({
      message: `Recalled ${t.token_number} to ${t.counter_name}`,
      token: t,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
