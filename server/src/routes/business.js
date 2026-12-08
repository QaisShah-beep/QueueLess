import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { PLANS, getPlan, getEffectivePlan } from '../config/plans.js';

const router = Router();

// GET /api/business/profile
router.get('/profile', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, join_code, phone, address, category, description, opening_hours,
              subscription_plan, subscription_status, plan_selected_at, subscription_expires_at, account_status, created_at
       FROM businesses WHERE id = $1`,
      [req.user.businessId]
    );
    if (!rows[0]) return res.status(404).json({ message: 'Business not found.' });

    const b = rows[0];
    const plan = getPlan(b.subscription_plan);

    res.json({
      business: {
        id: b.id,
        name: b.name,
        joinCode: req.user.role === 'owner' ? b.join_code : undefined,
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
        planDetails: plan,
        createdAt: b.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/business/profile (Owner only)
router.put('/profile', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const { name, phone, address, category, description, openingHours } = req.body || {};
    if (!name?.trim()) {
      return res.status(400).json({ message: 'Business name is required.' });
    }

    const { rows } = await pool.query(
      `UPDATE businesses
       SET name = $1, phone = $2, address = $3, category = $4, description = $5, opening_hours = $6
       WHERE id = $7
       RETURNING id, name, join_code, phone, address, category, description, opening_hours, subscription_plan, subscription_status`,
      [
        name.trim(),
        phone?.trim() || null,
        address?.trim() || null,
        category?.trim() || null,
        description?.trim() || null,
        openingHours?.trim() || null,
        req.user.businessId,
      ]
    );

    const b = rows[0];
    res.json({
      message: 'Business profile updated successfully.',
      business: {
        id: b.id,
        name: b.name,
        joinCode: b.join_code,
        phone: b.phone || '',
        address: b.address || '',
        category: b.category || '',
        description: b.description || '',
        openingHours: b.opening_hours || '',
        subscriptionPlan: b.subscription_plan,
        subscriptionStatus: b.subscription_status,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/business/subscription - Select, Upgrade or Downgrade Plan (Owner only)
router.post('/subscription', requireAuth, requireRole('owner'), async (req, res, next) => {
  try {
    const { plan } = req.body || {};
    const normalizedPlan = plan?.toLowerCase();

    if (!normalizedPlan || !PLANS[normalizedPlan]) {
      return res.status(400).json({
        message: 'Invalid plan selected. Choose Free, Pro, or Premium.',
      });
    }

    const expiresAt =
      normalizedPlan === 'pro' || normalizedPlan === 'premium'
        ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        : null;

    const { rows } = await pool.query(
      `UPDATE businesses
       SET subscription_plan = $1,
           subscription_status = 'active',
           plan_selected_at = now(),
           subscription_expires_at = $2
       WHERE id = $3
       RETURNING id, name, subscription_plan, subscription_status, plan_selected_at, subscription_expires_at`,
      [normalizedPlan, expiresAt, req.user.businessId]
    );

    if (!rows[0]) {
      return res.status(404).json({ message: 'Business not found.' });
    }

    const b = rows[0];
    const planDetails = getPlan(b.subscription_plan);

    res.json({
      message: `Successfully updated subscription to ${planDetails.name} plan (${planDetails.price}/month).`,
      business: {
        id: b.id,
        name: b.name,
        subscriptionPlan: b.subscription_plan,
        subscriptionStatus: b.subscription_status,
        planSelectedAt: b.plan_selected_at,
        subscriptionExpiresAt: b.subscription_expires_at,
        planDetails,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/business/stats - Including Plan & Usage limits (supports optional branchId filter)
router.get('/stats', requireAuth, async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const requestedBranchId = req.query.branchId && req.query.branchId !== 'all' ? req.query.branchId : null;

    // Fetch business subscription
    const bizRes = await pool.query(
      'SELECT subscription_plan, subscription_status, plan_selected_at, subscription_expires_at, account_status FROM businesses WHERE id = $1',
      [businessId]
    );
    const biz = bizRes.rows[0] || {};
    const subStatus = biz.subscription_status || 'active';
    const selectedPlan = getPlan(biz.subscription_plan);
    const plan = getEffectivePlan(biz.subscription_plan, subStatus);

    const hasBranchFilter = Boolean(requestedBranchId);
    const statsParams = hasBranchFilter ? [businessId, requestedBranchId] : [businessId];
    const branchJoinClause = hasBranchFilter ? 'JOIN queues q ON q.id = t.queue_id' : '';
    const branchWhereClause = hasBranchFilter ? 'AND q.branch_id = $2' : '';

    // Filtered KPIs (all branches or selected branch)
    const statsQuery = `
      SELECT
        COUNT(*) AS total_customers,
        COUNT(*) FILTER (WHERE t.status = 'waiting') AS waiting_customers,
        COUNT(*) FILTER (WHERE t.status = 'serving') AS serving_customers,
        COUNT(*) FILTER (
          WHERE t.status = 'completed' AND (t.completed_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
        ) AS completed_today,
        COUNT(*) FILTER (
          WHERE t.status = 'skipped' AND (t.updated_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
        ) AS skipped_today
      FROM queue_tokens t
      ${branchJoinClause}
      WHERE t.business_id = $1 ${branchWhereClause}
    `;

    // Business-wide usage totals for subscription enforcement
    const usageQuery = `
      SELECT
        (
          SELECT COUNT(*)::int FROM queue_tokens
          WHERE business_id = $1
            AND (created_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
        ) AS tokens_today,
        (SELECT COUNT(*)::int FROM queues WHERE business_id = $1) AS total_queues,
        (SELECT COUNT(*)::int FROM queues WHERE business_id = $1 AND status = 'active') AS active_queues,
        (SELECT COUNT(*)::int FROM branches WHERE business_id = $1) AS total_branches
    `;

    const queuesQuery = `
      SELECT
        q.id,
        q.branch_id,
        br.name AS branch_name,
        q.name,
        q.prefix,
        q.avg_service_time,
        q.status,
        COUNT(t.id) FILTER (WHERE t.status = 'waiting') AS waiting_count,
        COUNT(t.id) FILTER (WHERE t.status = 'serving') AS serving_count,
        COUNT(t.id) FILTER (
          WHERE t.status = 'completed' AND (t.completed_at AT TIME ZONE 'Asia/Karachi')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date
        ) AS completed_today_count
      FROM queues q
      LEFT JOIN branches br ON br.id = q.branch_id
      LEFT JOIN queue_tokens t ON t.queue_id = q.id
      WHERE q.business_id = $1 ${hasBranchFilter ? 'AND q.branch_id = $2' : ''}
      GROUP BY q.id, br.name
      ORDER BY q.created_at ASC
    `;

    const [statsResult, usageResult, queuesResult] = await Promise.all([
      pool.query(statsQuery, statsParams),
      pool.query(usageQuery, [businessId]),
      pool.query(queuesQuery, statsParams),
    ]);

    const s = statsResult.rows[0];
    const usage = usageResult.rows[0];
    const totalQueues = usage.total_queues || 0;
    const activeQueues = usage.active_queues || 0;
    const tokensUsedToday = usage.tokens_today || 0;
    const maxTokensPerDay = plan.maxTokensPerDay || 50;
    const tokensRemainingToday = Math.max(0, maxTokensPerDay - tokensUsedToday);
    const maxActiveQueues = plan.maxActiveQueues || 5;
    const isQueueLimitReached = activeQueues >= maxActiveQueues;
    const isTokenLimitReached = tokensUsedToday >= maxTokensPerDay;

    res.json({
      stats: {
        totalCustomers: parseInt(s.total_customers, 10) || 0,
        waitingCustomers: parseInt(s.waiting_customers, 10) || 0,
        servingCustomers: parseInt(s.serving_customers, 10) || 0,
        completedToday: parseInt(s.completed_today, 10) || 0,
        skippedToday: parseInt(s.skipped_today, 10) || 0,
        tokensToday: tokensUsedToday,
      },
      subscription: {
        planId: biz.subscription_plan || 'free',
        hasSelectedPlan: Boolean(biz.subscription_plan),
        plan: selectedPlan.id,
        planName: selectedPlan.name,
        planPrice: selectedPlan.price,
        currency: selectedPlan.currency || 'PKR',
        period: selectedPlan.period,
        status: subStatus,
        planSelectedAt: biz.plan_selected_at,
        subscriptionExpiresAt: biz.subscription_expires_at,
        accountStatus: biz.account_status || 'active',
        activeQueues,
        maxActiveQueues,
        currentQueues: totalQueues,
        maxQueues: plan.maxActiveQueues,
        queueLimitReached: isQueueLimitReached,
        tokensUsedToday,
        maxTokensPerDay,
        tokensRemainingToday,
        tokenLimitReached: isTokenLimitReached,
        maxBranches: plan.maxBranches,
        totalBranches: usage.total_branches || 1,
        multiBranch: Boolean(plan.multiBranch),
        advancedStaffManagement: Boolean(plan.advancedStaffManagement),
        canAccessReports: Boolean(plan.canAccessReports),
        canExportReports: Boolean(plan.canExportReports),
        advancedAnalytics: Boolean(plan.advancedAnalytics),
        features: selectedPlan.features,
      },
      queues: queuesResult.rows.map((row) => ({
        id: row.id,
        branchId: row.branch_id,
        branchName: row.branch_name || 'Main Branch',
        name: row.name,
        prefix: row.prefix,
        avgServiceTime: row.avg_service_time,
        status: row.status,
        waitingCount: parseInt(row.waiting_count, 10) || 0,
        servingCount: parseInt(row.serving_count, 10) || 0,
        completedTodayCount: parseInt(row.completed_today_count, 10) || 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/business/staff
router.get('/staff', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, full_name, email, role, created_at
       FROM users
       WHERE business_id = $1
       ORDER BY role DESC, created_at ASC`,
      [req.user.businessId]
    );

    res.json({
      staff: rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        role: r.role,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
