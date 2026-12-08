import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { pool } from '../db.js';
import { requireAdmin } from '../middleware/auth.js';
import { PLANS } from '../config/plans.js';
import { getIo } from '../socket.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
});

const signAdminToken = (admin) =>
  jwt.sign(
    { sub: admin.id, role: 'admin', type: 'platform_admin' },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

// Helper to build a continuous 14-day PKT date series with 0 defaults
function buildDateSeries(days, rows, mapper) {
  const map = new Map();
  rows.forEach((r) => map.set(r.date, r));

  const now = new Date();
  const pktOffsetMs = 5 * 60 * 60 * 1000;
  const pktNow = new Date(now.getTime() + pktOffsetMs);

  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(pktNow.getTime() - i * 24 * 60 * 60 * 1000);
    const isoDate = d.toISOString().slice(0, 10);
    const row = map.get(isoDate);
    series.push(mapper(isoDate, row));
  }
  return series;
}

// POST /api/admin/login - Platform Admin Login (No public admin registration)
router.post('/login', adminLoginLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!EMAIL_RE.test(email || '') || !password) {
      return res.status(400).json({ message: 'Enter your administrator email and password.' });
    }

    const { rows } = await pool.query(
      'SELECT id, full_name, email, password_hash, role, created_at, last_login_at FROM admins WHERE LOWER(email) = $1',
      [email.trim().toLowerCase()]
    );
    const admin = rows[0];
    const valid = admin && (await bcrypt.compare(password, admin.password_hash));

    if (!valid) {
      return res.status(401).json({ message: 'Incorrect administrator email or password.' });
    }

    await pool.query('UPDATE admins SET last_login_at = now() WHERE id = $1', [admin.id]);

    res.json({
      token: signAdminToken(admin),
      admin: {
        id: admin.id,
        fullName: admin.full_name,
        email: admin.email,
        role: admin.role,
        createdAt: admin.created_at,
        lastLoginAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/me - Verify admin session
router.get('/me', requireAdmin, (req, res) => {
  res.json({ admin: req.admin });
});

// GET /api/admin/overview - Admin Dashboard & Platform Monitoring statistics from PostgreSQL
router.get('/overview', requireAdmin, async (_req, res, next) => {
  try {
    const [bizRes, usersRes, queuesRes, tokensRes, regTrendRes, tokenTrendRes, recentBizRes] =
      await Promise.all([
        pool.query(`
          SELECT
            COUNT(*)::int AS total_businesses,
            COUNT(*) FILTER (WHERE account_status = 'active')::int AS active_businesses,
            COUNT(*) FILTER (WHERE account_status = 'suspended')::int AS suspended_businesses,
            COUNT(*) FILTER (WHERE subscription_plan = 'free')::int AS free_plan_count,
            COUNT(*) FILTER (WHERE subscription_plan = 'pro')::int AS pro_plan_count,
            COUNT(*) FILTER (WHERE subscription_plan = 'premium')::int AS premium_plan_count,
            COUNT(*) FILTER (WHERE subscription_plan IS NULL)::int AS unselected_plan_count
          FROM businesses
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_users,
            COUNT(*) FILTER (WHERE role = 'owner')::int AS total_owners,
            COUNT(*) FILTER (WHERE role = 'staff')::int AS total_staff
          FROM users
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_queues,
            COUNT(*) FILTER (WHERE status = 'active')::int AS active_queues,
            COUNT(*) FILTER (WHERE status = 'paused')::int AS paused_queues,
            COUNT(*) FILTER (WHERE status = 'closed')::int AS closed_queues
          FROM queues
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_tokens,
            COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_tokens,
            COUNT(*) FILTER (WHERE status = 'waiting')::int AS waiting_tokens,
            COUNT(*) FILTER (WHERE status = 'serving')::int AS serving_tokens,
            COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped_tokens,
            COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_tokens,
            COUNT(*) FILTER (
              WHERE (created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
            )::int AS tokens_today,
            COUNT(*) FILTER (
              WHERE status = 'completed'
                AND (completed_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
            )::int AS completed_today
          FROM queue_tokens
        `),
        pool.query(`
          SELECT
            (created_at AT TIME ZONE 'Asia/Karachi')::date::text AS date,
            COUNT(*)::int AS count
          FROM businesses
          WHERE (created_at AT TIME ZONE 'Asia/Karachi')::date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date - INTERVAL '13 days'
          GROUP BY date
          ORDER BY date ASC
        `),
        pool.query(`
          SELECT
            (created_at AT TIME ZONE 'Asia/Karachi')::date::text AS date,
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
          FROM queue_tokens
          WHERE (created_at AT TIME ZONE 'Asia/Karachi')::date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date - INTERVAL '13 days'
          GROUP BY date
          ORDER BY date ASC
        `),
        pool.query(`
          SELECT
            b.id,
            b.name,
            b.category,
            b.subscription_plan,
            b.subscription_status,
            b.account_status,
            b.created_at,
            u.full_name AS owner_name,
            u.email AS owner_email
          FROM businesses b
          LEFT JOIN users u ON u.business_id = b.id AND u.role = 'owner'
          ORDER BY b.created_at DESC
          LIMIT 8
        `),
      ]);

    const b = bizRes.rows[0];
    const u = usersRes.rows[0];
    const q = queuesRes.rows[0];
    const t = tokensRes.rows[0];

    const registrationTrends = buildDateSeries(14, regTrendRes.rows, (date, row) => ({
      date,
      count: row ? row.count : 0,
    }));

    const tokenActivityTrends = buildDateSeries(14, tokenTrendRes.rows, (date, row) => ({
      date,
      total: row ? row.total : 0,
      completed: row ? row.completed : 0,
    }));

    res.json({
      stats: {
        totalBusinesses: b.total_businesses,
        activeBusinesses: b.active_businesses,
        suspendedBusinesses: b.suspended_businesses,
        totalUsers: u.total_users,
        totalOwners: u.total_owners,
        totalStaff: u.total_staff,
        totalQueues: q.total_queues,
        activeQueues: q.active_queues,
        pausedQueues: q.paused_queues,
        closedQueues: q.closed_queues,
        totalTokens: t.total_tokens,
        customersServed: t.completed_tokens,
        completedTokens: t.completed_tokens,
        waitingTokens: t.waiting_tokens,
        servingTokens: t.serving_tokens,
        skippedTokens: t.skipped_tokens,
        cancelledTokens: t.cancelled_tokens,
        tokensToday: t.tokens_today,
        completedToday: t.completed_today,
        freePlanBusinesses: b.free_plan_count,
        proPlanBusinesses: b.pro_plan_count,
        premiumPlanBusinesses: b.premium_plan_count,
        unselectedPlanBusinesses: b.unselected_plan_count,
      },
      registrationTrends,
      tokenActivityTrends,
      recentBusinesses: recentBizRes.rows.map((row) => ({
        id: row.id,
        name: row.name,
        category: row.category || '',
        subscriptionPlan: row.subscription_plan || null,
        subscriptionStatus: row.subscription_status || 'active',
        accountStatus: row.account_status || 'active',
        ownerName: row.owner_name || 'Unknown',
        ownerEmail: row.owner_email || '',
        createdAt: row.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/businesses - List and search all registered businesses
router.get('/businesses', requireAdmin, async (req, res, next) => {
  try {
    const { search = '', accountStatus = 'all', plan = 'all' } = req.query;

    const conditions = [];
    const params = [];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      const idx = params.length;
      conditions.push(`(b.name ILIKE $${idx} OR u.email ILIKE $${idx} OR u.full_name ILIKE $${idx})`);
    }

    if (accountStatus === 'active' || accountStatus === 'suspended') {
      params.push(accountStatus);
      conditions.push(`b.account_status = $${params.length}`);
    }

    if (['free', 'pro', 'premium'].includes(plan)) {
      params.push(plan);
      conditions.push(`b.subscription_plan = $${params.length}`);
    } else if (plan === 'none') {
      conditions.push('b.subscription_plan IS NULL');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT
        b.id,
        b.name,
        b.join_code,
        b.phone,
        b.address,
        b.category,
        b.description,
        b.opening_hours,
        b.subscription_plan,
        b.subscription_status,
        b.plan_selected_at,
        b.subscription_expires_at,
        b.account_status,
        b.suspended_at,
        b.suspension_reason,
        b.created_at,
        u.id AS owner_id,
        u.full_name AS owner_name,
        u.email AS owner_email,
        (SELECT COUNT(*)::int FROM users u2 WHERE u2.business_id = b.id AND u2.role = 'staff') AS staff_count,
        (SELECT COUNT(*)::int FROM queues q WHERE q.business_id = b.id) AS total_queues,
        (SELECT COUNT(*)::int FROM queues q WHERE q.business_id = b.id AND q.status = 'active') AS active_queues,
        (SELECT COUNT(*)::int FROM queue_tokens t WHERE t.business_id = b.id) AS total_tokens,
        (SELECT COUNT(*)::int FROM queue_tokens t WHERE t.business_id = b.id AND t.status = 'completed') AS completed_tokens,
        (
          SELECT COUNT(*)::int FROM queue_tokens t
          WHERE t.business_id = b.id
            AND (t.created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
        ) AS tokens_today
      FROM businesses b
      LEFT JOIN users u ON u.business_id = b.id AND u.role = 'owner'
      ${whereClause}
      ORDER BY b.created_at DESC
    `;

    const { rows } = await pool.query(query, params);

    res.json({
      businesses: rows.map((r) => ({
        id: r.id,
        name: r.name,
        joinCode: r.join_code,
        phone: r.phone || '',
        address: r.address || '',
        category: r.category || '',
        description: r.description || '',
        openingHours: r.opening_hours || '',
        subscriptionPlan: r.subscription_plan || null,
        subscriptionStatus: r.subscription_status || 'active',
        planSelectedAt: r.plan_selected_at,
        subscriptionExpiresAt: r.subscription_expires_at,
        accountStatus: r.account_status || 'active',
        suspendedAt: r.suspended_at,
        suspensionReason: r.suspension_reason || '',
        createdAt: r.created_at,
        owner: r.owner_id
          ? {
              id: r.owner_id,
              fullName: r.owner_name,
              email: r.owner_email,
            }
          : null,
        metrics: {
          staffCount: r.staff_count,
          totalQueues: r.total_queues,
          activeQueues: r.active_queues,
          totalTokens: r.total_tokens,
          completedTokens: r.completed_tokens,
          tokensToday: r.tokens_today,
        },
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/businesses/:id - Detailed view for a single business
router.get('/businesses/:id', requireAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;

    const bizRes = await pool.query(
      `SELECT id, name, join_code, phone, address, category, description, opening_hours,
              subscription_plan, subscription_status, plan_selected_at, subscription_expires_at,
              account_status, suspended_at, suspension_reason, created_at
       FROM businesses WHERE id = $1`,
      [id]
    );
    if (!bizRes.rows[0]) {
      return res.status(404).json({ message: 'Business not found.' });
    }
    const b = bizRes.rows[0];

    const [usersRes, queuesRes, tokenSummaryRes] = await Promise.all([
      pool.query(
        `SELECT id, full_name, email, role, created_at
         FROM users WHERE business_id = $1
         ORDER BY role DESC, created_at ASC`,
        [id]
      ),
      pool.query(
        `SELECT
           q.id, q.name, q.prefix, q.status, q.avg_service_time, q.created_at,
           COUNT(t.id)::int AS total_tokens,
           COUNT(t.id) FILTER (WHERE t.status = 'waiting')::int AS waiting_count,
           COUNT(t.id) FILTER (WHERE t.status = 'completed')::int AS completed_count
         FROM queues q
         LEFT JOIN queue_tokens t ON t.queue_id = q.id
         WHERE q.business_id = $1
         GROUP BY q.id
         ORDER BY q.created_at ASC`,
        [id]
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_tokens,
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_tokens,
           COUNT(*) FILTER (WHERE status = 'waiting')::int AS waiting_tokens,
           COUNT(*) FILTER (WHERE status = 'serving')::int AS serving_tokens,
           COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped_tokens,
           COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_tokens
         FROM queue_tokens WHERE business_id = $1`,
        [id]
      ),
    ]);

    const owner = usersRes.rows.find((u) => u.role === 'owner') || null;
    const staff = usersRes.rows.filter((u) => u.role === 'staff');

    res.json({
      business: {
        id: b.id,
        name: b.name,
        joinCode: b.join_code,
        phone: b.phone || '',
        address: b.address || '',
        category: b.category || '',
        description: b.description || '',
        openingHours: b.opening_hours || '',
        subscriptionPlan: b.subscription_plan || null,
        subscriptionStatus: b.subscription_status || 'active',
        planSelectedAt: b.plan_selected_at,
        subscriptionExpiresAt: b.subscription_expires_at,
        accountStatus: b.account_status || 'active',
        suspendedAt: b.suspended_at,
        suspensionReason: b.suspension_reason || '',
        createdAt: b.created_at,
      },
      owner: owner
        ? {
            id: owner.id,
            fullName: owner.full_name,
            email: owner.email,
            createdAt: owner.created_at,
          }
        : null,
      staff: staff.map((s) => ({
        id: s.id,
        fullName: s.full_name,
        email: s.email,
        createdAt: s.created_at,
      })),
      queues: queuesRes.rows.map((q) => ({
        id: q.id,
        name: q.name,
        prefix: q.prefix,
        status: q.status,
        avgServiceTime: q.avg_service_time,
        totalTokens: q.total_tokens,
        waitingCount: q.waiting_count,
        completedCount: q.completed_count,
        createdAt: q.created_at,
      })),
      tokenSummary: tokenSummaryRes.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/businesses/:id/status - Suspend or reactivate business account
router.patch('/businesses/:id/status', requireAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { accountStatus, reason } = req.body || {};

    if (!['active', 'suspended'].includes(accountStatus)) {
      return res.status(400).json({ message: 'Invalid status. Must be "active" or "suspended".' });
    }

    const cleanReason = accountStatus === 'suspended' ? (reason?.trim() || null) : null;
    const suspendedAt = accountStatus === 'suspended' ? new Date() : null;

    const { rows } = await pool.query(
      `UPDATE businesses
       SET account_status = $1,
           suspended_at = $2,
           suspension_reason = $3
       WHERE id = $4
       RETURNING id, name, account_status, suspended_at, suspension_reason`,
      [accountStatus, suspendedAt, cleanReason, id]
    );

    if (!rows[0]) {
      return res.status(404).json({ message: 'Business not found.' });
    }

    const updated = rows[0];
    const io = getIo();
    if (io) {
      io.to(`business:${id}`).emit('business:status_changed', {
        businessId: id,
        accountStatus: updated.account_status,
        suspensionReason: updated.suspension_reason,
      });
    }

    res.json({
      message:
        updated.account_status === 'suspended'
          ? `${updated.name} has been suspended. Existing data is preserved.`
          : `${updated.name} has been reactivated.`,
      business: {
        id: updated.id,
        name: updated.name,
        accountStatus: updated.account_status,
        suspendedAt: updated.suspended_at,
        suspensionReason: updated.suspension_reason || '',
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/subscriptions - Plans summary + all business subscriptions
router.get('/subscriptions', requireAdmin, async (_req, res, next) => {
  try {
    const [planCountsRes, listRes] = await Promise.all([
      pool.query(`
        SELECT
          subscription_plan,
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE subscription_status = 'active')::int AS active_count,
          COUNT(*) FILTER (WHERE subscription_status != 'active')::int AS inactive_count
        FROM businesses
        GROUP BY subscription_plan
      `),
      pool.query(`
        SELECT
          b.id,
          b.name,
          b.account_status,
          b.subscription_plan,
          b.subscription_status,
          b.plan_selected_at,
          b.subscription_expires_at,
          b.created_at,
          u.full_name AS owner_name,
          u.email AS owner_email,
          (SELECT COUNT(*)::int FROM queues q WHERE q.business_id = b.id AND q.status = 'active') AS active_queues,
          (
            SELECT COUNT(*)::int FROM queue_tokens t
            WHERE t.business_id = b.id
              AND (t.created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
          ) AS tokens_today
        FROM businesses b
        LEFT JOIN users u ON u.business_id = b.id AND u.role = 'owner'
        ORDER BY b.created_at DESC
      `),
    ]);

    const countsMap = new Map();
    planCountsRes.rows.forEach((r) => {
      countsMap.set(r.subscription_plan || 'none', {
        total: r.total,
        activeCount: r.active_count,
        inactiveCount: r.inactive_count,
      });
    });

    const plans = Object.values(PLANS).map((p) => {
      const counts = countsMap.get(p.id) || { total: 0, activeCount: 0, inactiveCount: 0 };
      return {
        ...p,
        subscriberCount: counts.total,
        activeSubscribers: counts.activeCount,
        inactiveSubscribers: counts.inactiveCount,
      };
    });

    res.json({
      plans,
      unselectedPlanCount: countsMap.get('none')?.total || 0,
      subscriptions: listRes.rows.map((r) => ({
        id: r.id,
        businessName: r.name,
        ownerName: r.owner_name || 'Unknown',
        ownerEmail: r.owner_email || '',
        accountStatus: r.account_status || 'active',
        subscriptionPlan: r.subscription_plan || null,
        subscriptionStatus: r.subscription_status || 'active',
        planSelectedAt: r.plan_selected_at,
        subscriptionExpiresAt: r.subscription_expires_at,
        createdAt: r.created_at,
        activeQueues: r.active_queues,
        tokensToday: r.tokens_today,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/businesses/:id/subscription - Manage subscription status, plan or expiry
router.patch('/businesses/:id/subscription', requireAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { subscriptionStatus, subscriptionPlan, subscriptionExpiresAt } = req.body || {};

    const validStatuses = ['active', 'inactive', 'expired', 'cancelled'];
    if (subscriptionStatus && !validStatuses.includes(subscriptionStatus)) {
      return res.status(400).json({
        message: `Invalid subscription status. Choose one of: ${validStatuses.join(', ')}`,
      });
    }

    if (subscriptionPlan && !PLANS[subscriptionPlan.toLowerCase()]) {
      return res.status(400).json({ message: 'Invalid plan. Choose free, pro, or premium.' });
    }

    const existingRes = await pool.query(
      'SELECT subscription_plan, subscription_status, subscription_expires_at, plan_selected_at FROM businesses WHERE id = $1',
      [id]
    );
    if (!existingRes.rows[0]) {
      return res.status(404).json({ message: 'Business not found.' });
    }

    const cur = existingRes.rows[0];
    const nextPlan = subscriptionPlan ? subscriptionPlan.toLowerCase() : cur.subscription_plan;
    const nextStatus = subscriptionStatus || cur.subscription_status || 'active';

    let nextExpiry = cur.subscription_expires_at;
    if (subscriptionExpiresAt !== undefined) {
      nextExpiry = subscriptionExpiresAt ? new Date(subscriptionExpiresAt) : null;
      if (nextExpiry && isNaN(nextExpiry.getTime())) {
        return res.status(400).json({ message: 'Invalid expiry date format.' });
      }
    } else if (subscriptionPlan && nextPlan !== cur.subscription_plan) {
      nextExpiry =
        nextPlan === 'free'
          ? null
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }

    const { rows } = await pool.query(
      `UPDATE businesses
       SET subscription_plan = $1,
           subscription_status = $2,
           subscription_expires_at = $3,
           plan_selected_at = COALESCE(plan_selected_at, now())
       WHERE id = $4
       RETURNING id, name, subscription_plan, subscription_status, plan_selected_at, subscription_expires_at`,
      [nextPlan, nextStatus, nextExpiry, id]
    );

    const updated = rows[0];
    const io = getIo();
    if (io) {
      io.to(`business:${id}`).emit('business:updated', {
        businessId: id,
        action: 'subscription:updated',
      });
    }

    res.json({
      message: `Subscription updated for ${updated.name}.`,
      subscription: {
        id: updated.id,
        businessName: updated.name,
        subscriptionPlan: updated.subscription_plan,
        subscriptionStatus: updated.subscription_status,
        planSelectedAt: updated.plan_selected_at,
        subscriptionExpiresAt: updated.subscription_expires_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
