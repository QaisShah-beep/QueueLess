import { Router } from 'express';
import bcrypt from 'bcrypt';
import { pool } from '../db.js';
import {
  requireAuth,
  requireStaffManagement,
  normalizePermissions,
} from '../middleware/auth.js';
import { notifyStaffUpdate } from '../socket.js';

const router = Router();
const SALT_ROUNDS = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// GET /api/staff - List business staff with branches, counters, permissions, and activity
router.get('/', requireAuth, requireStaffManagement, async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const plan = req.user.effectivePlan;
    const { search = '', branchId = 'all', status = 'all' } = req.query;

    const conditions = ["u.business_id = $1", "u.role = 'staff'"];
    const params = [businessId];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      const idx = params.length;
      conditions.push(`(u.full_name ILIKE $${idx} OR u.email ILIKE $${idx})`);
    }

    if (status === 'active') {
      conditions.push('u.is_active = true');
    } else if (status === 'inactive') {
      conditions.push('u.is_active = false');
    }

    if (branchId && branchId !== 'all') {
      params.push(branchId);
      conditions.push(
        `EXISTS (SELECT 1 FROM staff_branch_assignments sba2 WHERE sba2.user_id = u.id AND sba2.branch_id = $${params.length})`
      );
    }

    const staffRes = await pool.query(
      `SELECT
         u.id,
         u.full_name,
         u.email,
         u.role,
         u.is_active,
         u.permissions,
         u.created_at,
         COUNT(t.id) FILTER (WHERE t.status = 'completed')::int AS total_served,
         COUNT(t.id) FILTER (
           WHERE t.status = 'completed'
             AND (t.completed_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
         )::int AS served_today,
         COUNT(t.id) FILTER (WHERE t.status = 'serving')::int AS currently_serving
       FROM users u
       LEFT JOIN queue_tokens t ON t.served_by = u.id AND t.business_id = u.business_id
       WHERE ${conditions.join(' AND ')}
       GROUP BY u.id
       ORDER BY u.created_at DESC`,
      params
    );

    const staffIds = staffRes.rows.map((r) => r.id);

    let branchRows = [];
    let counterRows = [];
    if (staffIds.length > 0) {
      const [bRes, cRes] = await Promise.all([
        pool.query(
          `SELECT sba.user_id, b.id AS branch_id, b.name, b.code, b.status, b.is_default
           FROM staff_branch_assignments sba
           JOIN branches b ON b.id = sba.branch_id
           WHERE sba.business_id = $1 AND sba.user_id = ANY($2::uuid[])
           ORDER BY b.is_default DESC, b.created_at ASC`,
          [businessId, staffIds]
        ),
        pool.query(
          `SELECT sca.user_id, sca.queue_id, sca.counter_label, q.name AS queue_name, q.prefix, q.branch_id, q.status AS queue_status
           FROM staff_counter_assignments sca
           JOIN queues q ON q.id = sca.queue_id
           WHERE sca.business_id = $1 AND sca.user_id = ANY($2::uuid[])
           ORDER BY q.created_at ASC`,
          [businessId, staffIds]
        ),
      ]);
      branchRows = bRes.rows;
      counterRows = cRes.rows;
    }

    const branchesByUser = new Map();
    branchRows.forEach((b) => {
      if (!branchesByUser.has(b.user_id)) branchesByUser.set(b.user_id, []);
      branchesByUser.get(b.user_id).push({
        branchId: b.branch_id,
        name: b.name,
        code: b.code || '',
        status: b.status,
        isDefault: b.is_default,
      });
    });

    const countersByUser = new Map();
    counterRows.forEach((c) => {
      if (!countersByUser.has(c.user_id)) countersByUser.set(c.user_id, []);
      countersByUser.get(c.user_id).push({
        queueId: c.queue_id,
        queueName: c.queue_name,
        prefix: c.prefix,
        branchId: c.branch_id,
        queueStatus: c.queue_status,
        counterLabel: c.counter_label || 'Counter 1',
      });
    });

    res.json({
      capabilities: {
        planId: plan.id,
        planName: plan.name,
        advancedStaffManagement: Boolean(plan.advancedStaffManagement),
        multiBranch: Boolean(plan.multiBranch),
      },
      staff: staffRes.rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        role: r.role,
        isActive: r.is_active !== false,
        permissions: normalizePermissions(r.permissions),
        createdAt: r.created_at,
        branches: branchesByUser.get(r.id) || [],
        counters: countersByUser.get(r.id) || [],
        activity: {
          servedToday: r.served_today,
          totalServed: r.total_served,
          currentlyServing: r.currently_serving,
        },
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Helper to resolve validated branchIds & counterAssignments respecting plan rules
async function validateAssignmentsAndPermissions({
  client,
  businessId,
  plan,
  branchIds,
  counterAssignments,
  permissions,
}) {
  // Fetch business branches and queues
  const [branchesRes, queuesRes] = await Promise.all([
    client.query(
      'SELECT id, name, status, is_default FROM branches WHERE business_id = $1 ORDER BY is_default DESC, created_at ASC',
      [businessId]
    ),
    client.query('SELECT id, branch_id, name FROM queues WHERE business_id = $1', [businessId]),
  ]);

  const allBranches = branchesRes.rows;
  const defaultBranch = allBranches.find((b) => b.is_default) || allBranches[0];
  const validBranchIds = new Set(allBranches.map((b) => b.id));
  const queueMap = new Map(queuesRes.rows.map((q) => [q.id, q]));

  // Normalize permissions
  const normPerms = normalizePermissions(permissions);

  // Plan gate: canManageStaff requires Pro/Premium
  if (normPerms.canManageStaff && !plan.advancedStaffManagement) {
    return {
      errorStatus: 403,
      errorBody: {
        code: 'UPGRADE_REQUIRED',
        message: 'Staff management permissions are available on Pro and Premium plans. Please upgrade to assign advanced staff permissions.',
      },
    };
  }

  // Validate branch assignments
  let resolvedBranchIds = [];
  if (Array.isArray(branchIds) && branchIds.length > 0) {
    const uniqueBranchIds = [...new Set(branchIds.filter((id) => validBranchIds.has(id)))];
    if (!plan.multiBranch) {
      const nonDefault = uniqueBranchIds.some((id) => defaultBranch && id !== defaultBranch.id);
      if (uniqueBranchIds.length > 1 || nonDefault) {
        return {
          errorStatus: 403,
          errorBody: {
            code: 'UPGRADE_REQUIRED',
            message: 'Multi-branch staff assignment is available on the Premium plan. Upgrade to Premium to assign staff across branches.',
          },
        };
      }
    }
    resolvedBranchIds = uniqueBranchIds;
  }

  if (resolvedBranchIds.length === 0 && defaultBranch) {
    resolvedBranchIds = [defaultBranch.id];
  }

  // Validate counter assignments (deduplicated by queueId)
  const resolvedCounters = [];
  const seenQueues = new Set();

  if (Array.isArray(counterAssignments)) {
    for (const item of counterAssignments) {
      const qId = typeof item === 'string' ? item : item?.queueId;
      if (!qId || !queueMap.has(qId) || seenQueues.has(qId)) continue;

      const q = queueMap.get(qId);
      // Ensure queue belongs to one of the staff's assigned branches (on multi-branch or default)
      if (q.branch_id && !resolvedBranchIds.includes(q.branch_id)) {
        if (!plan.multiBranch) {
          continue;
        }
        // Automatically ensure branch assignment matches queue's branch on Premium
        if (validBranchIds.has(q.branch_id) && !resolvedBranchIds.includes(q.branch_id)) {
          resolvedBranchIds.push(q.branch_id);
        }
      }

      const rawLabel = typeof item === 'object' ? item.counterLabel : '';
      const cleanLabel = rawLabel?.trim()
        ? rawLabel.trim().slice(0, 60)
        : 'Counter 1';

      if (!plan.advancedStaffManagement && cleanLabel !== 'Counter 1') {
        return {
          errorStatus: 403,
          errorBody: {
            code: 'UPGRADE_REQUIRED',
            message: 'Assigning custom counter names is available on Pro and Premium plans.',
          },
        };
      }

      seenQueues.add(qId);
      resolvedCounters.push({ queueId: qId, counterLabel: cleanLabel });
    }
  }

  return {
    normPerms,
    resolvedBranchIds,
    resolvedCounters,
  };
}

// POST /api/staff - Create a new staff member directly
router.post('/', requireAuth, requireStaffManagement, async (req, res, next) => {
  const {
    fullName,
    email,
    password,
    isActive = true,
    permissions,
    branchIds,
    counterAssignments,
  } = req.body || {};

  const errors = {};
  if (!fullName?.trim()) errors.fullName = 'Enter staff full name.';
  if (!EMAIL_RE.test(email || '')) errors.email = 'Enter a valid email address.';
  if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Use at least 8 characters with a letter and a number.';
  }
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ message: 'Please fix the highlighted fields.', errors });
  }

  const businessId = req.user.businessId;
  const plan = req.user.effectivePlan;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const validation = await validateAssignmentsAndPermissions({
      client,
      businessId,
      plan,
      branchIds,
      counterAssignments,
      permissions,
    });

    if (validation.errorStatus) {
      await client.query('ROLLBACK');
      return res.status(validation.errorStatus).json(validation.errorBody);
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const inserted = await client.query(
      `INSERT INTO users (business_id, full_name, email, password_hash, role, is_active, permissions)
       VALUES ($1, $2, $3, $4, 'staff', $5, $6::jsonb)
       RETURNING id, full_name, email, role, is_active, permissions, created_at`,
      [
        businessId,
        fullName.trim(),
        email.trim().toLowerCase(),
        passwordHash,
        isActive !== false,
        JSON.stringify(validation.normPerms),
      ]
    );
    const staffUser = inserted.rows[0];

    for (const bId of validation.resolvedBranchIds) {
      await client.query(
        `INSERT INTO staff_branch_assignments (business_id, user_id, branch_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, branch_id) DO NOTHING`,
        [businessId, staffUser.id, bId]
      );
    }

    // If Free plan and no explicit counters chosen, assign active default branch queues so staff can operate immediately
    let countersToInsert = validation.resolvedCounters;
    if (plan.id === 'free' && !Array.isArray(counterAssignments)) {
      const defaultQueuesRes = await client.query(
        'SELECT id FROM queues WHERE business_id = $1 AND branch_id = ANY($2::uuid[])',
        [businessId, validation.resolvedBranchIds]
      );
      countersToInsert = defaultQueuesRes.rows.map((q) => ({
        queueId: q.id,
        counterLabel: 'Counter 1',
      }));
    }

    for (const c of countersToInsert) {
      await client.query(
        `INSERT INTO staff_counter_assignments (business_id, user_id, queue_id, counter_label)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, queue_id) DO UPDATE SET counter_label = EXCLUDED.counter_label`,
        [businessId, staffUser.id, c.queueId, c.counterLabel]
      );
    }

    await client.query('COMMIT');

    notifyStaffUpdate(businessId, staffUser.id, { action: 'staff:created' });

    res.status(201).json({
      message: `Staff member ${staffUser.full_name} added successfully.`,
      staff: {
        id: staffUser.id,
        fullName: staffUser.full_name,
        email: staffUser.email,
        role: staffUser.role,
        isActive: staffUser.is_active,
        permissions: normalizePermissions(staffUser.permissions),
        createdAt: staffUser.created_at,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({
        message: 'An account with this email already exists.',
        errors: { email: 'An account with this email already exists.' },
      });
    }
    next(err);
  } finally {
    client.release();
  }
});

// PATCH /api/staff/:id - Update staff status, permissions, branch & counter assignments
router.patch('/:id', requireAuth, requireStaffManagement, async (req, res, next) => {
  const { id } = req.params;
  const { fullName, isActive, permissions, branchIds, counterAssignments } = req.body || {};
  const businessId = req.user.businessId;
  const plan = req.user.effectivePlan;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      "SELECT id, full_name, email, role, is_active, permissions FROM users WHERE id = $1 AND business_id = $2 AND role = 'staff'",
      [id, businessId]
    );

    if (!existingRes.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Staff member not found.' });
    }

    const existing = existingRes.rows[0];
    if (req.user.id === id && isActive === false) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'You cannot deactivate your own account.' });
    }

    const nextFullName = fullName?.trim() || existing.full_name;
    const nextIsActive = isActive !== undefined ? Boolean(isActive) : existing.is_active;

    // Validate permissions & assignments if provided
    const targetPermissions = permissions !== undefined ? permissions : existing.permissions;

    let currentBranches = branchIds;
    if (currentBranches === undefined) {
      const bRes = await client.query(
        'SELECT branch_id FROM staff_branch_assignments WHERE user_id = $1 AND business_id = $2',
        [id, businessId]
      );
      currentBranches = bRes.rows.map((r) => r.branch_id);
    }

    let currentCounters = counterAssignments;
    if (currentCounters === undefined) {
      const cRes = await client.query(
        'SELECT queue_id AS "queueId", counter_label AS "counterLabel" FROM staff_counter_assignments WHERE user_id = $1 AND business_id = $2',
        [id, businessId]
      );
      currentCounters = cRes.rows;
    }

    // Only enforce plan gates on newly submitted changes so existing downgraded data doesn't block reactivating/renaming
    const nextNormPerms = normalizePermissions(targetPermissions);
    if (permissions !== undefined && nextNormPerms.canManageStaff && !plan.advancedStaffManagement) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        code: 'UPGRADE_REQUIRED',
        message: 'Assigning Staff Management permission requires Pro or Premium plan.',
      });
    }

    if (branchIds !== undefined || counterAssignments !== undefined || permissions !== undefined) {
      const validation = await validateAssignmentsAndPermissions({
        client,
        businessId,
        plan,
        branchIds: branchIds !== undefined ? branchIds : currentBranches,
        counterAssignments: counterAssignments !== undefined ? counterAssignments : currentCounters,
        permissions: permissions !== undefined ? targetPermissions : existing.permissions,
      });

      if (validation.errorStatus && (branchIds !== undefined || counterAssignments !== undefined || permissions !== undefined)) {
        // Check if this error came from existing pre-downgrade data when user only toggled isActive
        const onlyStatusToggle =
          branchIds === undefined && counterAssignments === undefined && permissions === undefined;
        if (!onlyStatusToggle) {
          await client.query('ROLLBACK');
          return res.status(validation.errorStatus).json(validation.errorBody);
        }
      }

      if (!validation.errorStatus) {
        if (branchIds !== undefined) {
          await client.query(
            'DELETE FROM staff_branch_assignments WHERE user_id = $1 AND business_id = $2',
            [id, businessId]
          );
          for (const bId of validation.resolvedBranchIds) {
            await client.query(
              `INSERT INTO staff_branch_assignments (business_id, user_id, branch_id)
               VALUES ($1, $2, $3)
               ON CONFLICT (user_id, branch_id) DO NOTHING`,
              [businessId, id, bId]
            );
          }
        }

        if (counterAssignments !== undefined) {
          await client.query(
            'DELETE FROM staff_counter_assignments WHERE user_id = $1 AND business_id = $2',
            [id, businessId]
          );
          for (const c of validation.resolvedCounters) {
            await client.query(
              `INSERT INTO staff_counter_assignments (business_id, user_id, queue_id, counter_label)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (user_id, queue_id) DO UPDATE SET counter_label = EXCLUDED.counter_label`,
              [businessId, id, c.queueId, c.counterLabel]
            );
          }
        }
      }
    }

    const updatedRes = await client.query(
      `UPDATE users
       SET full_name = $1, is_active = $2, permissions = $3::jsonb
       WHERE id = $4 AND business_id = $5 AND role = 'staff'
       RETURNING id, full_name, email, role, is_active, permissions, created_at`,
      [nextFullName, nextIsActive, JSON.stringify(nextNormPerms), id, businessId]
    );

    await client.query('COMMIT');

    const u = updatedRes.rows[0];
    notifyStaffUpdate(businessId, id, {
      action: 'staff:updated',
      isActive: u.is_active,
    });

    res.json({
      message: `Updated ${u.full_name} successfully.`,
      staff: {
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        role: u.role,
        isActive: u.is_active,
        permissions: normalizePermissions(u.permissions),
        createdAt: u.created_at,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// DELETE /api/staff/:id - Remove staff member (preserves historical tokens)
router.delete('/:id', requireAuth, requireStaffManagement, async (req, res, next) => {
  try {
    const { id } = req.params;
    const businessId = req.user.businessId;

    if (req.user.id === id) {
      return res.status(400).json({ message: 'You cannot remove your own account.' });
    }

    const { rows } = await pool.query(
      "DELETE FROM users WHERE id = $1 AND business_id = $2 AND role = 'staff' RETURNING id, full_name",
      [id, businessId]
    );

    if (!rows[0]) {
      return res.status(404).json({ message: 'Staff member not found.' });
    }

    notifyStaffUpdate(businessId, id, { action: 'staff:deleted' });

    res.json({ message: `Removed staff member "${rows[0].full_name}".` });
  } catch (err) {
    next(err);
  }
});

export default router;
