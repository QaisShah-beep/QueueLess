import { Router } from 'express';
import QRCode from 'qrcode';
import { pool } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notifyQueueUpdate } from '../socket.js';
import { getEffectivePlan } from '../config/plans.js';
import {
  notifyQueueStatusChange,
  recalculateQueueAndNotify,
} from '../services/notifications.js';

const router = Router();

// GET /api/queues - list queues for user's business (filtered for staff assignments & optional branchId)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const requestedBranchId = req.query.branchId && req.query.branchId !== 'all' ? req.query.branchId : null;

    const conditions = ['q.business_id = $1'];
    const params = [businessId];

    if (requestedBranchId) {
      params.push(requestedBranchId);
      conditions.push(`q.branch_id = $${params.length}`);
    }

    let counterLabelMap = new Map();
    if (req.user.role === 'staff') {
      const assignedQueueIds = req.user.assignedQueueIds || [];
      if (assignedQueueIds.length === 0) {
        return res.json({ queues: [] });
      }
      params.push(assignedQueueIds);
      conditions.push(`q.id = ANY($${params.length}::uuid[])`);
      counterLabelMap = new Map(
        (req.user.assignedCounters || []).map((c) => [c.queueId, c.counterLabel])
      );
    }

    const query = `
      SELECT
        q.*,
        br.name AS branch_name,
        br.status AS branch_status,
        COUNT(t.id) FILTER (WHERE t.status = 'waiting') AS waiting_count,
        COUNT(t.id) FILTER (WHERE t.status = 'serving') AS serving_count,
        COUNT(t.id) FILTER (
          WHERE t.status = 'completed'
            AND (t.completed_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
        ) AS completed_today,
        (
          SELECT t2.token_number
          FROM queue_tokens t2
          WHERE t2.queue_id = q.id AND t2.status = 'serving'
          ORDER BY t2.called_at DESC
          LIMIT 1
        ) AS current_serving_token,
        (
          SELECT t2.called_at
          FROM queue_tokens t2
          WHERE t2.queue_id = q.id AND t2.status = 'serving'
          ORDER BY t2.called_at DESC
          LIMIT 1
        ) AS current_serving_called_at
      FROM queues q
      LEFT JOIN branches br ON br.id = q.branch_id
      LEFT JOIN queue_tokens t ON t.queue_id = q.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY q.id, br.name, br.status
      ORDER BY q.created_at ASC
    `;
    const { rows } = await pool.query(query, params);

    res.json({
      queues: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id,
        branchName: r.branch_name || 'Main Branch',
        branchStatus: r.branch_status || 'active',
        name: r.name,
        prefix: r.prefix,
        description: r.description || '',
        avgServiceTime: r.avg_service_time,
        status: r.status,
        currentSequence: r.current_sequence,
        assignedCounterLabel: counterLabelMap.get(r.id) || null,
        waitingCount: parseInt(r.waiting_count, 10) || 0,
        servingCount: parseInt(r.serving_count, 10) || 0,
        completedToday: parseInt(r.completed_today, 10) || 0,
        currentServingToken: r.current_serving_token || null,
        currentServingCalledAt: r.current_serving_called_at || null,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Helper to resolve branch for queue create/update
async function resolveQueueBranch(businessId, requestedBranchId, effectivePlan) {
  const defaultRes = await pool.query(
    'SELECT id, name FROM branches WHERE business_id = $1 AND is_default = true LIMIT 1',
    [businessId]
  );
  const defaultBranch = defaultRes.rows[0];

  if (!requestedBranchId || (defaultBranch && requestedBranchId === defaultBranch.id)) {
    return { branchId: defaultBranch?.id || null, branchName: defaultBranch?.name || 'Main Branch' };
  }

  if (!effectivePlan.multiBranch) {
    return {
      errorStatus: 403,
      errorBody: {
        code: 'UPGRADE_REQUIRED',
        message: 'Assigning queues to multiple branches is available on the Premium plan (Rs. 1,999/month).',
      },
    };
  }

  const targetRes = await pool.query(
    'SELECT id, name FROM branches WHERE id = $1 AND business_id = $2',
    [requestedBranchId, businessId]
  );
  if (!targetRes.rows[0]) {
    return {
      errorStatus: 404,
      errorBody: { message: 'Selected branch was not found.' },
    };
  }

  return { branchId: targetRes.rows[0].id, branchName: targetRes.rows[0].name };
}

// POST /api/queues - create new queue (Owner only)
router.post('/', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const { name, prefix, description, avgServiceTime, status, branchId } = req.body || {};
    const errors = {};

    if (!name?.trim()) errors.name = 'Please provide a queue name.';
    const cleanPrefix = (prefix?.trim() || name?.trim()?.charAt(0) || 'Q')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 5) || 'Q';

    const parsedAvgTime = parseInt(avgServiceTime, 10);
    const validAvgTime = !isNaN(parsedAvgTime) && parsedAvgTime > 0 ? parsedAvgTime : 5;
    const validStatus = ['active', 'paused', 'closed'].includes(status) ? status : 'active';

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: 'Validation failed.', errors });
    }

    // Check plan active queue limit if creating an active queue
    const bizRes = await pool.query(
      'SELECT subscription_plan, subscription_status FROM businesses WHERE id = $1',
      [req.user.businessId]
    );
    const plan = getEffectivePlan(bizRes.rows[0]?.subscription_plan, bizRes.rows[0]?.subscription_status);

    const branchCheck = await resolveQueueBranch(req.user.businessId, branchId, plan);
    if (branchCheck.errorStatus) {
      return res.status(branchCheck.errorStatus).json(branchCheck.errorBody);
    }

    if (validStatus === 'active') {
      const countRes = await pool.query(
        "SELECT COUNT(*) AS count FROM queues WHERE business_id = $1 AND status = 'active'",
        [req.user.businessId]
      );
      const currentActiveCount = parseInt(countRes.rows[0].count, 10) || 0;

      if (currentActiveCount >= plan.maxActiveQueues) {
        return res.status(403).json({
          message: `You have reached your limit of ${plan.maxActiveQueues} active queues on the ${plan.name} plan. Please upgrade your plan to activate more queues.`,
          code: 'LIMIT_EXCEEDED',
          limitType: 'queues',
          currentCount: currentActiveCount,
          maxQueues: plan.maxActiveQueues,
          currentPlan: plan.name,
        });
      }
    }

    const { rows } = await pool.query(
      `INSERT INTO queues (business_id, branch_id, name, prefix, description, avg_service_time, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        req.user.businessId,
        branchCheck.branchId,
        name.trim(),
        cleanPrefix,
        description?.trim() || null,
        validAvgTime,
        validStatus,
      ]
    );

    const q = rows[0];
    notifyQueueUpdate(req.user.businessId, q.id, { action: 'queue:created' }, q.branch_id);

    res.status(201).json({
      message: 'Queue created successfully.',
      queue: {
        id: q.id,
        branchId: q.branch_id,
        branchName: branchCheck.branchName,
        name: q.name,
        prefix: q.prefix,
        description: q.description || '',
        avgServiceTime: q.avg_service_time,
        status: q.status,
        currentSequence: q.current_sequence,
        waitingCount: 0,
        servingCount: 0,
        completedToday: 0,
        currentServingToken: null,
        createdAt: q.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/queues/:id - get queue details, waiting tokens, serving tokens (Owner & authorized Staff)
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (req.user.role === 'staff' && !req.user.assignedQueueIds.includes(id)) {
      return res.status(403).json({
        code: 'COUNTER_NOT_ASSIGNED',
        message: 'You are not assigned to access this counter or branch.',
      });
    }

    const queueRes = await pool.query(
      `SELECT q.*, b.name AS business_name, br.name AS branch_name
       FROM queues q
       JOIN businesses b ON b.id = q.business_id
       LEFT JOIN branches br ON br.id = q.branch_id
       WHERE q.id = $1 AND q.business_id = $2`,
      [id, req.user.businessId]
    );

    if (!queueRes.rows[0]) {
      return res.status(404).json({ message: 'Queue not found.' });
    }
    const q = queueRes.rows[0];

    // Fetch tokens for this queue
    const tokensRes = await pool.query(
      `SELECT t.*, u.full_name AS served_by_name
       FROM queue_tokens t
       LEFT JOIN users u ON u.id = t.served_by
       WHERE t.queue_id = $1
       ORDER BY
         CASE
           WHEN t.status = 'serving' THEN 1
           WHEN t.status = 'waiting' THEN 2
           WHEN t.status = 'skipped' THEN 3
           ELSE 4
         END,
         t.sequence_number ASC`,
      [id]
    );

    const tokens = tokensRes.rows.map((t) => ({
      id: t.id,
      tokenNumber: t.token_number,
      sequenceNumber: t.sequence_number,
      customerName: t.customer_name,
      customerPhone: t.customer_phone,
      customerEmail: t.customer_email,
      status: t.status,
      counterName: t.counter_name,
      servedByName: t.served_by_name,
      notes: t.notes,
      calledAt: t.called_at,
      completedAt: t.completed_at,
      createdAt: t.created_at,
    }));

    const waitingTokens = tokens.filter((t) => t.status === 'waiting');
    const servingTokens = tokens.filter((t) => t.status === 'serving');
    const skippedTokens = tokens.filter((t) => t.status === 'skipped');
    const completedTokens = tokens.filter((t) => t.status === 'completed');

    res.json({
      queue: {
        id: q.id,
        businessId: q.business_id,
        businessName: q.business_name,
        branchId: q.branch_id,
        branchName: q.branch_name || 'Main Branch',
        name: q.name,
        prefix: q.prefix,
        description: q.description || '',
        avgServiceTime: q.avg_service_time,
        status: q.status,
        currentSequence: q.current_sequence,
        waitingCount: waitingTokens.length,
        servingCount: servingTokens.length,
        completedToday: completedTokens.filter(
          (t) => new Date(t.completedAt).toDateString() === new Date().toDateString()
        ).length,
        currentServing: servingTokens[0] || null,
        createdAt: q.created_at,
      },
      tokens: {
        waiting: waitingTokens,
        serving: servingTokens,
        skipped: skippedTokens,
        recentCompleted: completedTokens.slice(-20),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/queues/:id - update queue (Owner only)
router.put('/:id', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, prefix, description, avgServiceTime, status, branchId } = req.body || {};

    if (!name?.trim()) {
      return res.status(400).json({ message: 'Queue name is required.' });
    }

    const cleanPrefix = (prefix?.trim() || name?.trim()?.charAt(0) || 'Q')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 5) || 'Q';

    const parsedAvgTime = parseInt(avgServiceTime, 10);
    const validAvgTime = !isNaN(parsedAvgTime) && parsedAvgTime > 0 ? parsedAvgTime : 5;
    const validStatus = ['active', 'paused', 'closed'].includes(status) ? status : 'active';

    const existingQueueRes = await pool.query(
      'SELECT status, branch_id FROM queues WHERE id = $1 AND business_id = $2',
      [id, req.user.businessId]
    );
    if (!existingQueueRes.rows[0]) {
      return res.status(404).json({ message: 'Queue not found.' });
    }

    const bizRes = await pool.query(
      'SELECT name, subscription_plan, subscription_status FROM businesses WHERE id = $1',
      [req.user.businessId]
    );
    const plan = getEffectivePlan(bizRes.rows[0]?.subscription_plan, bizRes.rows[0]?.subscription_status);
    const businessName = bizRes.rows[0]?.name || 'QueueLess Business';
    const previousStatus = existingQueueRes.rows[0].status;

    let nextBranchId = existingQueueRes.rows[0].branch_id;
    if (branchId && branchId !== nextBranchId) {
      const branchCheck = await resolveQueueBranch(req.user.businessId, branchId, plan);
      if (branchCheck.errorStatus) {
        return res.status(branchCheck.errorStatus).json(branchCheck.errorBody);
      }
      nextBranchId = branchCheck.branchId;
    }

    if (validStatus === 'active' && existingQueueRes.rows[0].status !== 'active') {
      const countRes = await pool.query(
        "SELECT COUNT(*) AS count FROM queues WHERE business_id = $1 AND status = 'active'",
        [req.user.businessId]
      );
      const currentActiveCount = parseInt(countRes.rows[0].count, 10) || 0;
      if (currentActiveCount >= plan.maxActiveQueues) {
        return res.status(403).json({
          message: `You have reached your limit of ${plan.maxActiveQueues} active queues on the ${plan.name} plan. Please upgrade your plan to activate more queues.`,
          code: 'LIMIT_EXCEEDED',
          limitType: 'queues',
          currentCount: currentActiveCount,
          maxQueues: plan.maxActiveQueues,
          currentPlan: plan.name,
        });
      }
    }

    const { rows } = await pool.query(
      `UPDATE queues
       SET name = $1, prefix = $2, description = $3, avg_service_time = $4, status = $5, branch_id = $6, updated_at = now()
       WHERE id = $7 AND business_id = $8
       RETURNING *`,
      [
        name.trim(),
        cleanPrefix,
        description?.trim() || null,
        validAvgTime,
        validStatus,
        nextBranchId,
        id,
        req.user.businessId,
      ]
    );

    const q = rows[0];
    if (previousStatus !== q.status) {
      await notifyQueueStatusChange({
        queueId: q.id,
        businessId: req.user.businessId,
        queueName: q.name,
        businessName,
        previousStatus,
        newStatus: q.status,
        updatedAt: q.updated_at,
        effectivePlan: plan,
      });
    }
    await recalculateQueueAndNotify(q.id);
    notifyQueueUpdate(req.user.businessId, q.id, { action: 'queue:updated', queueStatus: q.status }, q.branch_id);

    res.json({
      message: 'Queue updated successfully.',
      queue: {
        id: q.id,
        branchId: q.branch_id,
        name: q.name,
        prefix: q.prefix,
        description: q.description || '',
        avgServiceTime: q.avg_service_time,
        status: q.status,
        currentSequence: q.current_sequence,
        updatedAt: q.updated_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/queues/:id - delete queue (Owner only)
router.delete('/:id', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      'DELETE FROM queues WHERE id = $1 AND business_id = $2 RETURNING id, name, branch_id',
      [id, req.user.businessId]
    );

    if (!rows[0]) {
      return res.status(404).json({ message: 'Queue not found.' });
    }

    notifyQueueUpdate(req.user.businessId, id, { action: 'queue:deleted' }, rows[0].branch_id);

    res.json({ message: `Queue "${rows[0].name}" deleted successfully.` });
  } catch (err) {
    next(err);
  }
});

// GET /api/queues/:id/qr - generate QR code and link data
router.get('/:id/qr', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (req.user.role === 'staff' && !req.user.assignedQueueIds.includes(id)) {
      return res.status(403).json({ message: 'You are not assigned to access this counter.' });
    }

    const { rows } = await pool.query(
      `SELECT q.id, q.name, q.prefix, b.name AS business_name
       FROM queues q
       JOIN businesses b ON b.id = q.business_id
       WHERE q.id = $1 AND q.business_id = $2`,
      [id, req.user.businessId]
    );

    if (!rows[0]) {
      return res.status(404).json({ message: 'Queue not found.' });
    }

    const q = rows[0];
    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    const joinUrl = `${clientUrl}/queue/${q.id}`;

    const qrDataUrl = await QRCode.toDataURL(joinUrl, {
      width: 400,
      margin: 2,
      color: {
        dark: '#1e1b4b',
        light: '#ffffff',
      },
    });

    const qrSvg = await QRCode.toString(joinUrl, {
      type: 'svg',
      margin: 2,
      color: {
        dark: '#1e1b4b',
        light: '#ffffff',
      },
    });

    res.json({
      queueId: q.id,
      queueName: q.name,
      businessName: q.business_name,
      prefix: q.prefix,
      joinUrl,
      qrDataUrl,
      qrSvg,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
