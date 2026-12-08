import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { getEffectivePlan } from '../config/plans.js';

export const DEFAULT_STAFF_PERMISSIONS = {
  canCallNext: true,
  canComplete: true,
  canSkip: true,
  canRecall: true,
  canAddWalkIn: true,
  canManageStaff: false,
};

export function normalizePermissions(raw) {
  const perms = typeof raw === 'object' && raw !== null ? raw : {};
  return {
    canCallNext: perms.canCallNext !== false,
    canComplete: perms.canComplete !== false,
    canSkip: perms.canSkip !== false,
    canRecall: perms.canRecall !== false,
    canAddWalkIn: perms.canAddWalkIn !== false,
    canManageStaff: Boolean(perms.canManageStaff),
  };
}

export async function loadStaffAssignments(userId, businessId, effectivePlan) {
  const [branchRes, counterRes] = await Promise.all([
    pool.query(
      `SELECT b.id AS branch_id, b.name, b.code, b.status, b.is_default
       FROM staff_branch_assignments sba
       JOIN branches b ON b.id = sba.branch_id
       WHERE sba.user_id = $1 AND sba.business_id = $2
       ORDER BY b.is_default DESC, b.created_at ASC`,
      [userId, businessId]
    ),
    pool.query(
      `SELECT sca.queue_id, sca.counter_label, q.name AS queue_name, q.prefix, q.branch_id, b.status AS branch_status, b.is_default AS branch_is_default
       FROM staff_counter_assignments sca
       JOIN queues q ON q.id = sca.queue_id
       LEFT JOIN branches b ON b.id = q.branch_id
       WHERE sca.user_id = $1 AND sca.business_id = $2
       ORDER BY q.created_at ASC`,
      [userId, businessId]
    ),
  ]);

  let assignedBranches = branchRes.rows;
  let assignedCounters = counterRes.rows;

  // On single-branch plans (after downgrade from Premium), restrict operations to active default branch
  if (!effectivePlan.multiBranch) {
    const defaultOnly = assignedBranches.filter((b) => b.is_default && b.status === 'active');
    const activeDefaultIds = new Set(defaultOnly.map((b) => b.branch_id));
    assignedBranches = defaultOnly;
    assignedCounters = assignedCounters.filter(
      (c) => !c.branch_id || activeDefaultIds.has(c.branch_id)
    );
  } else {
    assignedBranches = assignedBranches.filter((b) => b.status === 'active');
    const activeBranchIds = new Set(assignedBranches.map((b) => b.branch_id));
    assignedCounters = assignedCounters.filter(
      (c) => !c.branch_id || activeBranchIds.has(c.branch_id)
    );
  }

  return {
    assignedBranches: assignedBranches.map((b) => ({
      id: b.branch_id,
      name: b.name,
      code: b.code || '',
      status: b.status,
      isDefault: b.is_default,
    })),
    assignedCounters: assignedCounters.map((c) => ({
      queueId: c.queue_id,
      queueName: c.queue_name,
      prefix: c.prefix,
      branchId: c.branch_id,
      counterLabel: c.counter_label || 'Counter 1',
    })),
  };
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Please log in to continue.' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    // Prevent platform admin tokens from masquerading as business users
    if (payload.role === 'admin' || payload.type === 'platform_admin') {
      return res.status(403).json({ message: 'Admin accounts cannot access business user routes.' });
    }

    const { rows } = await pool.query(
      `SELECT u.id, u.role, u.business_id, u.full_name, u.email, u.is_active, u.permissions,
              b.account_status, b.suspension_reason, b.subscription_plan, b.subscription_status
       FROM users u
       JOIN businesses b ON b.id = u.business_id
       WHERE u.id = $1`,
      [payload.sub]
    );

    if (!rows[0]) {
      return res.status(401).json({ message: 'User account not found.' });
    }

    const u = rows[0];

    if (u.account_status === 'suspended') {
      return res.status(403).json({
        code: 'BUSINESS_SUSPENDED',
        message: u.suspension_reason
          ? `Your business account has been suspended: ${u.suspension_reason}`
          : 'Your business account has been suspended by the platform administrator. Please contact support.',
      });
    }

    if (u.role === 'staff' && u.is_active === false) {
      return res.status(403).json({
        code: 'STAFF_DEACTIVATED',
        message: 'Your staff account has been deactivated by your business owner.',
      });
    }

    const effectivePlan = getEffectivePlan(u.subscription_plan, u.subscription_status);
    const permissions =
      u.role === 'owner'
        ? {
            canCallNext: true,
            canComplete: true,
            canSkip: true,
            canRecall: true,
            canAddWalkIn: true,
            canManageStaff: true,
          }
        : normalizePermissions(u.permissions);

    let assignedBranches = [];
    let assignedCounters = [];
    if (u.role === 'staff') {
      const assignments = await loadStaffAssignments(u.id, u.business_id, effectivePlan);
      assignedBranches = assignments.assignedBranches;
      assignedCounters = assignments.assignedCounters;
    }

    req.user = {
      id: u.id,
      role: u.role,
      businessId: u.business_id,
      fullName: u.full_name,
      email: u.email,
      isActive: u.is_active !== false,
      permissions,
      effectivePlan,
      assignedBranches,
      assignedCounters,
      assignedBranchIds: assignedBranches.map((b) => b.id),
      assignedQueueIds: assignedCounters.map((c) => c.queueId),
    };
    next();
  } catch (err) {
    res.status(401).json({ message: 'Your session has expired. Please log in again.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: 'You do not have permission to perform this action.',
      });
    }
    next();
  };
}

export function requireStaffManagement(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Please log in to continue.' });
  }
  if (req.user.role === 'owner') {
    return next();
  }
  if (
    req.user.role === 'staff' &&
    req.user.permissions?.canManageStaff &&
    req.user.effectivePlan?.advancedStaffManagement
  ) {
    return next();
  }
  return res.status(403).json({
    message: 'You do not have permission to manage staff members.',
  });
}

export async function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ message: 'Administrator authentication required.' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Admin session expired. Please log in again.' });
  }

  if (payload.role !== 'admin' || payload.type !== 'platform_admin') {
    return res.status(403).json({
      code: 'ADMIN_REQUIRED',
      message: 'Access denied. Platform administrator privileges are required.',
    });
  }

  try {
    const { rows } = await pool.query(
      'SELECT id, full_name, email, role, created_at, last_login_at FROM admins WHERE id = $1',
      [payload.sub]
    );

    if (!rows[0]) {
      return res.status(401).json({ message: 'Administrator account not found.' });
    }

    req.admin = {
      id: rows[0].id,
      fullName: rows[0].full_name,
      email: rows[0].email,
      role: rows[0].role,
      createdAt: rows[0].created_at,
      lastLoginAt: rows[0].last_login_at,
    };
    next();
  } catch (err) {
    next(err);
  }
}
