import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notifyBranchUpdate } from '../socket.js';

const router = Router();

// GET /api/branches - List branches for business (staff sees only assigned active branches)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const plan = req.user.effectivePlan;

    if (req.user.role === 'staff') {
      const assignedIds = req.user.assignedBranchIds || [];
      if (assignedIds.length === 0) {
        return res.json({
          multiBranch: Boolean(plan.multiBranch),
          branches: [],
        });
      }

      const { rows } = await pool.query(
        `SELECT b.*,
                COUNT(DISTINCT q.id)::int AS total_queues,
                COUNT(DISTINCT q.id) FILTER (WHERE q.status = 'active')::int AS active_queues
         FROM branches b
         LEFT JOIN queues q ON q.branch_id = b.id
         WHERE b.business_id = $1 AND b.id = ANY($2::uuid[]) AND b.status = 'active'
         GROUP BY b.id
         ORDER BY b.is_default DESC, b.created_at ASC`,
        [businessId, assignedIds]
      );

      return res.json({
        multiBranch: Boolean(plan.multiBranch),
        branches: rows.map((b) => ({
          id: b.id,
          name: b.name,
          code: b.code || '',
          address: b.address || '',
          phone: b.phone || '',
          status: b.status,
          isDefault: b.is_default,
          totalQueues: b.total_queues,
          activeQueues: b.active_queues,
          createdAt: b.created_at,
        })),
      });
    }

    // Owner view: all branches with queue & staff counts
    const { rows } = await pool.query(
      `SELECT
         b.*,
         (SELECT COUNT(*)::int FROM queues q WHERE q.branch_id = b.id) AS total_queues,
         (SELECT COUNT(*)::int FROM queues q WHERE q.branch_id = b.id AND q.status = 'active') AS active_queues,
         (SELECT COUNT(*)::int FROM staff_branch_assignments sba WHERE sba.branch_id = b.id) AS staff_count
       FROM branches b
       WHERE b.business_id = $1
       ORDER BY b.is_default DESC, b.created_at ASC`,
      [businessId]
    );

    res.json({
      multiBranch: Boolean(plan.multiBranch),
      branches: rows.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code || '',
        address: b.address || '',
        phone: b.phone || '',
        status: b.status,
        isDefault: b.is_default,
        totalQueues: b.total_queues,
        activeQueues: b.active_queues,
        staffCount: b.staff_count,
        createdAt: b.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/branches/stats - Branch-wise performance comparison (Premium only)
router.get('/stats', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const plan = req.user.effectivePlan;

    if (!plan.multiBranch) {
      return res.status(403).json({
        code: 'UPGRADE_REQUIRED',
        message: 'Branch performance comparisons are available on the Premium plan (Rs. 1,999/month). Upgrade to Premium to unlock multi-branch analytics.',
      });
    }

    const { rows } = await pool.query(
      `SELECT
         b.id,
         b.name,
         b.code,
         b.status,
         b.is_default,
         (SELECT COUNT(*)::int FROM queues q WHERE q.branch_id = b.id) AS total_queues,
         (SELECT COUNT(*)::int FROM queues q WHERE q.branch_id = b.id AND q.status = 'active') AS active_queues,
         (SELECT COUNT(*)::int FROM staff_branch_assignments sba WHERE sba.branch_id = b.id) AS staff_count,
         COUNT(t.id)::int AS total_customers,
         COUNT(t.id) FILTER (WHERE t.status = 'waiting')::int AS waiting_customers,
         COUNT(t.id) FILTER (WHERE t.status = 'completed')::int AS completed_tokens,
         COUNT(t.id) FILTER (WHERE t.status = 'skipped')::int AS skipped_tokens,
         COUNT(t.id) FILTER (WHERE t.status = 'serving')::int AS serving_customers
       FROM branches b
       LEFT JOIN queues q ON q.branch_id = b.id
       LEFT JOIN queue_tokens t ON t.queue_id = q.id
       WHERE b.business_id = $1
       GROUP BY b.id
       ORDER BY b.is_default DESC, b.created_at ASC`,
      [businessId]
    );

    res.json({
      branches: rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code || '',
        status: r.status,
        isDefault: r.is_default,
        totalQueues: r.total_queues,
        activeQueues: r.active_queues,
        staffCount: r.staff_count,
        totalCustomers: r.total_customers,
        waitingCustomers: r.waiting_customers,
        customersServed: r.completed_tokens,
        completedTokens: r.completed_tokens,
        skippedTokens: r.skipped_tokens,
        servingCustomers: r.serving_customers,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/branches - Create new branch (Owner only, Premium required)
router.post('/', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const plan = req.user.effectivePlan;

    if (!plan.multiBranch) {
      return res.status(403).json({
        code: 'UPGRADE_REQUIRED',
        message: 'Multiple branches are available on the Premium plan (Rs. 1,999/month). Please upgrade to Premium to create additional branches.',
      });
    }

    const { name, code, address, phone, status } = req.body || {};
    if (!name?.trim()) {
      return res.status(400).json({ message: 'Branch name is required.' });
    }

    const cleanCode = code?.trim()
      ? code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
      : name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'BR';
    const validStatus = ['active', 'inactive'].includes(status) ? status : 'active';

    const { rows } = await pool.query(
      `INSERT INTO branches (business_id, name, code, address, phone, status, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, false)
       RETURNING *`,
      [
        businessId,
        name.trim(),
        cleanCode,
        address?.trim() || null,
        phone?.trim() || null,
        validStatus,
      ]
    );

    const br = rows[0];
    notifyBranchUpdate(businessId, br.id, { action: 'branch:created' });

    res.status(201).json({
      message: `Branch "${br.name}" created successfully.`,
      branch: {
        id: br.id,
        name: br.name,
        code: br.code || '',
        address: br.address || '',
        phone: br.phone || '',
        status: br.status,
        isDefault: br.is_default,
        totalQueues: 0,
        activeQueues: 0,
        staffCount: 0,
        createdAt: br.created_at,
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'A branch with this name already exists in your business.' });
    }
    next(err);
  }
});

// PUT /api/branches/:id - Edit branch or activate/deactivate (Owner only)
router.put('/:id', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const businessId = req.user.businessId;
    const plan = req.user.effectivePlan;
    const { name, code, address, phone, status } = req.body || {};

    const existingRes = await pool.query(
      'SELECT * FROM branches WHERE id = $1 AND business_id = $2',
      [id, businessId]
    );
    if (!existingRes.rows[0]) {
      return res.status(404).json({ message: 'Branch not found.' });
    }

    const existing = existingRes.rows[0];
    if (!plan.multiBranch && !existing.is_default) {
      return res.status(403).json({
        code: 'UPGRADE_REQUIRED',
        message: 'Managing multiple branches requires the Premium plan. Upgrade to Premium to manage secondary branches.',
      });
    }

    const nextName = name?.trim() || existing.name;
    const nextCode =
      code !== undefined
        ? code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20) || existing.code
        : existing.code;
    const nextStatus = ['active', 'inactive'].includes(status) ? status : existing.status;

    if (existing.is_default && nextStatus === 'inactive') {
      return res.status(400).json({ message: 'Your primary Main Branch cannot be deactivated.' });
    }

    const { rows } = await pool.query(
      `UPDATE branches
       SET name = $1, code = $2, address = $3, phone = $4, status = $5, updated_at = now()
       WHERE id = $6 AND business_id = $7
       RETURNING *`,
      [
        nextName,
        nextCode,
        address !== undefined ? address?.trim() || null : existing.address,
        phone !== undefined ? phone?.trim() || null : existing.phone,
        nextStatus,
        id,
        businessId,
      ]
    );

    const br = rows[0];
    notifyBranchUpdate(businessId, br.id, { action: 'branch:updated' });

    res.json({
      message: `Branch "${br.name}" updated successfully.`,
      branch: {
        id: br.id,
        name: br.name,
        code: br.code || '',
        address: br.address || '',
        phone: br.phone || '',
        status: br.status,
        isDefault: br.is_default,
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'A branch with this name already exists in your business.' });
    }
    next(err);
  }
});

export default router;
