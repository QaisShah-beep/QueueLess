import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { pool } from '../db.js';
import { requireAuth, normalizePermissions, loadStaffAssignments } from '../middleware/auth.js';
import { getEffectivePlan } from '../config/plans.js';

const router = Router();
const SALT_ROUNDS = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again in 15 minutes.' },
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many password reset requests. Please try again in 15 minutes.' },
});

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

async function buildPublicUser(row) {
  const effectivePlan = getEffectivePlan(row.subscription_plan, row.subscription_status);
  const permissions =
    row.role === 'owner'
      ? {
          canCallNext: true,
          canComplete: true,
          canSkip: true,
          canRecall: true,
          canAddWalkIn: true,
          canManageStaff: true,
        }
      : normalizePermissions(row.permissions);

  let assignedBranches = [];
  let assignedCounters = [];
  if (row.role === 'staff') {
    const assignments = await loadStaffAssignments(row.id, row.business_id, effectivePlan);
    assignedBranches = assignments.assignedBranches;
    assignedCounters = assignments.assignedCounters;
  }

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    isActive: row.is_active !== false,
    permissions,
    assignedBranches,
    assignedCounters,
    business: {
      id: row.business_id,
      name: row.business_name,
      joinCode: row.role === 'owner' ? row.join_code : undefined,
      subscriptionPlan: row.subscription_plan || 'free',
      subscriptionStatus: row.subscription_status || 'active',
      subscriptionExpiresAt: row.subscription_expires_at || null,
      accountStatus: row.account_status || 'active',
    },
  };
}

const USER_QUERY = `
  SELECT u.*, b.name AS business_name, b.join_code, b.subscription_plan, b.subscription_status, b.subscription_expires_at, b.account_status, b.suspension_reason, b.created_at AS business_created_at
  FROM users u JOIN businesses b ON b.id = u.business_id`;

// POST /api/auth/register
router.post('/register', authLimiter, async (req, res, next) => {
  const { fullName, email, password, role, businessName, joinCode } = req.body || {};
  const errors = {};

  if (!fullName?.trim()) errors.fullName = 'Enter your full name.';
  if (!EMAIL_RE.test(email || '')) errors.email = 'Enter a valid email address.';
  if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
    errors.password = 'Use at least 8 characters with a letter and a number.';
  if (!['owner', 'staff'].includes(role)) errors.role = 'Choose Business Owner or Staff.';
  if (role === 'owner' && !businessName?.trim()) errors.businessName = 'Enter your business name.';
  if (role === 'staff' && !joinCode?.trim()) errors.joinCode = 'Enter the business code from your owner.';
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Please fix the highlighted fields.', errors });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let business;
    let defaultBranchId = null;

    if (role === 'owner') {
      // Automatically assign Free Plan on new business registration (no forced plan selection)
      for (let i = 0; i < 5 && !business; i++) {
        const code = crypto.randomBytes(4).toString('hex').toUpperCase();
        const r = await client.query(
          `INSERT INTO businesses (name, join_code, subscription_plan, subscription_status, plan_selected_at, subscription_expires_at)
           VALUES ($1, $2, 'free', 'active', now(), NULL)
           ON CONFLICT (join_code) DO NOTHING
           RETURNING id`,
          [businessName.trim(), code]
        );
        business = r.rows[0];
      }
      if (!business) throw new Error('Could not generate a business code');

      // Create default Main Branch for the newly registered business
      const branchRes = await client.query(
        `INSERT INTO branches (business_id, name, code, status, is_default)
         VALUES ($1, 'Main Branch', 'MAIN', 'active', true)
         RETURNING id`,
        [business.id]
      );
      defaultBranchId = branchRes.rows[0]?.id || null;
    } else {
      const r = await client.query(
        'SELECT id, account_status, subscription_plan, subscription_status FROM businesses WHERE join_code = $1',
        [joinCode.trim().toUpperCase()]
      );
      business = r.rows[0];
      if (!business) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: 'Please fix the highlighted fields.',
          errors: { joinCode: 'We could not find a business with this code.' },
        });
      }
      if (business.account_status === 'suspended') {
        await client.query('ROLLBACK');
        return res.status(403).json({
          code: 'BUSINESS_SUSPENDED',
          message: 'This business account is currently suspended. New staff registration is disabled.',
        });
      }

      const branchRes = await client.query(
        'SELECT id FROM branches WHERE business_id = $1 AND is_default = true LIMIT 1',
        [business.id]
      );
      defaultBranchId = branchRes.rows[0]?.id || null;
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const inserted = await client.query(
      `INSERT INTO users (business_id, full_name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5, true) RETURNING id`,
      [business.id, fullName.trim(), email.trim().toLowerCase(), passwordHash, role]
    );
    const userId = inserted.rows[0].id;

    // Assign new staff member to default Main Branch (and queues on Free plan)
    if (role === 'staff' && defaultBranchId) {
      await client.query(
        `INSERT INTO staff_branch_assignments (business_id, user_id, branch_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, branch_id) DO NOTHING`,
        [business.id, userId, defaultBranchId]
      );

      const effPlan = getEffectivePlan(business.subscription_plan, business.subscription_status);
      if (effPlan.id === 'free') {
        await client.query(
          `INSERT INTO staff_counter_assignments (business_id, user_id, queue_id, counter_label)
           SELECT $1, $2, q.id, 'Counter 1'
           FROM queues q
           WHERE q.business_id = $1 AND (q.branch_id = $3 OR q.branch_id IS NULL)
           ON CONFLICT (user_id, queue_id) DO NOTHING`,
          [business.id, userId, defaultBranchId]
        );
      }
    }

    await client.query('COMMIT');

    const { rows } = await pool.query(`${USER_QUERY} WHERE u.id = $1`, [userId]);
    const userRow = rows[0];

    res.status(201).json({ token: signToken(userRow), user: await buildPublicUser(userRow) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505')
      return res.status(409).json({
        message: 'Please fix the highlighted fields.',
        errors: { email: 'An account with this email already exists. Try logging in.' },
      });
    next(err);
  } finally {
    client.release();
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const { email, password, role } = req.body || {};
    if (!EMAIL_RE.test(email || '') || !password)
      return res.status(400).json({ message: 'Enter your email and password.' });

    const { rows } = await pool.query(`${USER_QUERY} WHERE LOWER(u.email) = $1`, [email.trim().toLowerCase()]);
    const row = rows[0];
    const valid = row && (await bcrypt.compare(password, row.password_hash));
    if (!valid) return res.status(401).json({ message: 'Incorrect email or password.' });

    if (role && role !== row.role) {
      const label = row.role === 'owner' ? 'Business Owner' : 'Staff';
      return res.status(403).json({
        message: `This account is registered as ${label}. Switch the account type and try again.`,
      });
    }

    if (row.account_status === 'suspended') {
      return res.status(403).json({
        code: 'BUSINESS_SUSPENDED',
        message: row.suspension_reason
          ? `Your business account has been suspended: ${row.suspension_reason}`
          : 'Your business account has been suspended by the platform administrator. Please contact support.',
      });
    }

    if (row.role === 'staff' && row.is_active === false) {
      return res.status(403).json({
        code: 'STAFF_DEACTIVATED',
        message: 'Your staff account has been deactivated by your business owner. Please contact your manager.',
      });
    }

    res.json({ token: signToken(row), user: await buildPublicUser(row) });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(`${USER_QUERY} WHERE u.id = $1`, [req.user.id]);
    if (!rows[0]) return res.status(401).json({ message: 'Account not found.' });
    res.json({ user: await buildPublicUser(rows[0]) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password (Business Owner only)
router.post('/forgot-password', resetLimiter, async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (!EMAIL_RE.test(email || '')) {
      return res.status(400).json({ message: 'Enter a valid registered email address.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const { rows } = await pool.query(
      "SELECT id, full_name, email FROM users WHERE LOWER(email) = $1 AND role = 'owner'",
      [normalizedEmail]
    );

    // Always return the same confirmation response regardless of whether an owner account exists
    const genericResponse = {
      message:
        'If a registered Business Owner account matches that email, password reset instructions have been prepared.',
    };

    const owner = rows[0];
    if (!owner) {
      return res.json(genericResponse);
    }

    // Generate cryptographically secure single-use reset token and store SHA-256 hash only
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
        [owner.id]
      );
      await client.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + INTERVAL '15 minutes')`,
        [owner.id, tokenHash]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    const resetLink = `${clientUrl}/reset-password?token=${rawToken}`;
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[QueueLess Password Reset] Owner reset URL (${owner.email}): ${resetLink}`);
    }

    return res.json(genericResponse);
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/reset-password/verify?token=...
router.get('/reset-password/verify', resetLimiter, async (req, res, next) => {
  try {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken || rawToken.length < 32) {
      return res.status(400).json({ valid: false, message: 'Invalid or expired password reset link.' });
    }

    const tokenHash = hashResetToken(rawToken);
    const { rows } = await pool.query(
      `SELECT prt.id
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = $1
         AND prt.used_at IS NULL
         AND prt.expires_at > now()
         AND u.role = 'owner'`,
      [tokenHash]
    );

    if (!rows[0]) {
      return res.status(400).json({ valid: false, message: 'This password reset link is invalid or has expired.' });
    }

    res.json({ valid: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', resetLimiter, async (req, res, next) => {
  const { token, password, confirmPassword } = req.body || {};

  if (!token || String(token).trim().length < 32) {
    return res.status(400).json({ message: 'Invalid or expired password reset token.' });
  }
  if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return res.status(400).json({
      message: 'Password must be at least 8 characters and include both a letter and a number.',
    });
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return res.status(400).json({ message: 'Passwords do not match.' });
  }

  const tokenHash = hashResetToken(String(token).trim());
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT prt.id, prt.user_id
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = $1
         AND prt.used_at IS NULL
         AND prt.expires_at > now()
         AND u.role = 'owner'
       FOR UPDATE`,
      [tokenHash]
    );

    if (!tokenRes.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        message: 'This password reset link is invalid, expired, or has already been used.',
      });
    }

    const { id: resetId, user_id: userId } = tokenRes.rows[0];
    const newHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Update owner password and invalidate this token + any other open tokens for this owner
    await client.query('UPDATE users SET password_hash = $1 WHERE id = $2 AND role = $3', [
      newHash,
      userId,
      'owner',
    ]);
    await client.query(
      'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
      [userId]
    );
    await client.query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [resetId]);

    await client.query('COMMIT');

    res.json({
      message: 'Your password has been reset successfully. You can now log in with your new password.',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

export default router;
