import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getEffectivePlan } from '../config/plans.js';

const router = Router();

// Helper to sanitize date strings YYYY-MM-DD
function isValidDate(dateStr) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && !isNaN(new Date(dateStr).getTime());
}

// Build date filtering WHERE clause using Pakistan Time ('Asia/Karachi')
function buildDateCondition(period, startDate, endDate, tableAlias = '') {
  const prefix = tableAlias ? `${tableAlias}.` : '';
  const nowPkt = "CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi'";
  const tokenPkt = `(${prefix}created_at AT TIME ZONE 'Asia/Karachi')`;

  if (period === 'today') {
    return {
      condition: `${tokenPkt}::date = (${nowPkt})::date`,
      params: [],
    };
  }

  if (period === 'week') {
    return {
      condition: `${tokenPkt}::date >= (${nowPkt})::date - INTERVAL '6 days'`,
      params: [],
    };
  }

  if (period === 'month') {
    return {
      condition: `${tokenPkt}::date >= (${nowPkt})::date - INTERVAL '29 days'`,
      params: [],
    };
  }

  if (period === 'custom' && startDate && endDate && isValidDate(startDate) && isValidDate(endDate)) {
    return {
      condition: `${tokenPkt}::date >= $START_DATE::date AND ${tokenPkt}::date <= $END_DATE::date`,
      params: [startDate, endDate],
      isCustom: true,
    };
  }

  // Default to today
  return {
    condition: `${tokenPkt}::date = (${nowPkt})::date`,
    params: [],
  };
}

// Middleware: Check Plan Access for Reports
async function requirePlanReportsAccess(req, res, next) {
  try {
    const bizRes = await pool.query(
      'SELECT subscription_plan, subscription_status, name FROM businesses WHERE id = $1',
      [req.user.businessId]
    );

    if (!bizRes.rows[0]) {
      return res.status(404).json({ message: 'Business not found.' });
    }

    const planId = bizRes.rows[0].subscription_plan;
    const subStatus = bizRes.rows[0].subscription_status || 'active';
    const plan = getEffectivePlan(planId, subStatus);

    if (!plan.canAccessReports) {
      return res.status(403).json({
        code: 'UPGRADE_REQUIRED',
        message:
          subStatus !== 'active'
            ? `Your subscription status is currently "${subStatus}". Activate a Pro or Premium subscription to access Reports & Analytics.`
            : 'Reports & Analytics are available on Pro and Premium plans. Upgrade to Pro to view live analytics and performance reports.',
        currentPlan: plan.name,
      });
    }

    req.businessPlan = plan;
    req.businessName = bizRes.rows[0].name;
    next();
  } catch (err) {
    next(err);
  }
}

// GET /api/reports/analytics
router.get('/analytics', requireAuth, requireRole('owner'), requirePlanReportsAccess, async (req, res, next) => {
  try {
    const businessId = req.user.businessId;
    const plan = req.businessPlan;
    const { period = 'today', startDate, endDate, queueId } = req.query;

    // Check custom period restriction (Custom range is Premium only)
    let activePeriod = period;
    if (period === 'custom' && !plan.advancedAnalytics) {
      activePeriod = 'month'; // Gracefully fallback to monthly for Pro
    }

    // Build date condition
    const dateHelper = buildDateCondition(activePeriod, startDate, endDate, 't');
    let dateSql = dateHelper.condition;
    const queryParams = [businessId];

    if (dateHelper.isCustom) {
      dateSql = dateSql
        .replace('$START_DATE', `$${queryParams.length + 1}`)
        .replace('$END_DATE', `$${queryParams.length + 2}`);
      queryParams.push(dateHelper.params[0], dateHelper.params[1]);
    }

    // Optional queue filter (Premium can filter by specific queue)
    let queueFilterSql = '';
    if (queueId && queueId !== 'all') {
      queryParams.push(queueId);
      queueFilterSql = `AND t.queue_id = $${queryParams.length}`;
    }

    // 1. Overall Summary Metrics
    const summaryQuery = `
      SELECT
        COUNT(*) AS total_customers,
        COUNT(*) FILTER (WHERE t.status = 'completed') AS completed_customers,
        COUNT(*) FILTER (WHERE t.status = 'waiting') AS waiting_customers,
        COUNT(*) FILTER (WHERE t.status = 'serving') AS serving_customers,
        COUNT(*) FILTER (WHERE t.status = 'skipped') AS skipped_customers,
        COUNT(*) FILTER (WHERE t.status = 'cancelled') AS cancelled_customers,
        COALESCE(
          ROUND(
            AVG(EXTRACT(EPOCH FROM (t.called_at - t.created_at)) / 60)
            FILTER (WHERE t.called_at IS NOT NULL AND t.called_at >= t.created_at)::numeric,
            1
          ),
          0
        ) AS avg_wait_time_minutes,
        COALESCE(
          ROUND(
            AVG(EXTRACT(EPOCH FROM (t.completed_at - t.called_at)) / 60)
            FILTER (WHERE t.completed_at IS NOT NULL AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at)::numeric,
            1
          ),
          0
        ) AS avg_service_duration_minutes
      FROM queue_tokens t
      WHERE t.business_id = $1 AND ${dateSql} ${queueFilterSql}
    `;
    const summaryRes = await pool.query(summaryQuery, queryParams);
    const sumRow = summaryRes.rows[0] || {};

    const totalCustomers = parseInt(sumRow.total_customers, 10) || 0;
    const completedCustomers = parseInt(sumRow.completed_customers, 10) || 0;
    const waitingCustomers = parseInt(sumRow.waiting_customers, 10) || 0;
    const servingCustomers = parseInt(sumRow.serving_customers, 10) || 0;
    const skippedCustomers = parseInt(sumRow.skipped_customers, 10) || 0;
    const cancelledCustomers = parseInt(sumRow.cancelled_customers, 10) || 0;
    const avgWaitTime = parseFloat(sumRow.avg_wait_time_minutes) || 0;
    const avgServiceDuration = parseFloat(sumRow.avg_service_duration_minutes) || 0;
    const completionRate = totalCustomers > 0 ? Math.round((completedCustomers / totalCustomers) * 100) : 0;

    // 2. Hourly Breakdown (Pakistan Time PKT)
    const hourlyQuery = `
      SELECT
        EXTRACT(HOUR FROM (t.created_at AT TIME ZONE 'Asia/Karachi'))::int AS hour,
        COUNT(*) AS customer_count,
        COUNT(*) FILTER (WHERE t.status = 'completed') AS completed_count
      FROM queue_tokens t
      WHERE t.business_id = $1 AND ${dateSql} ${queueFilterSql}
      GROUP BY hour
      ORDER BY hour ASC
    `;
    const hourlyRes = await pool.query(hourlyQuery, queryParams);

    // Map all 24 hours (0-23)
    const hourlyDataMap = new Map();
    hourlyRes.rows.forEach((r) => {
      hourlyDataMap.set(r.hour, {
        total: parseInt(r.customer_count, 10) || 0,
        completed: parseInt(r.completed_count, 10) || 0,
      });
    });

    const hourlyDistribution = [];
    let peakHour = null;
    let peakCount = 0;

    for (let h = 8; h <= 21; h++) { // Standard business operating hours 8 AM to 9 PM, or 0-23
      const count = hourlyDataMap.get(h)?.total || 0;
      const completed = hourlyDataMap.get(h)?.completed || 0;

      const labelHour = h % 12 === 0 ? 12 : h % 12;
      const ampm = h >= 12 ? 'PM' : 'AM';
      const label = `${labelHour} ${ampm}`;

      hourlyDistribution.push({
        hour: h,
        label,
        count,
        completed,
      });

      if (count > peakCount) {
        peakCount = count;
        const nextHour = (h + 1) % 12 === 0 ? 12 : (h + 1) % 12;
        const nextAmpm = (h + 1) >= 12 ? 'PM' : 'AM';
        peakHour = `${label} – ${nextHour} ${nextAmpm}`;
      }
    }

    // 3. Daily Traffic Trend (for weekly, monthly, custom periods)
    const dailyQuery = `
      SELECT
        (t.created_at AT TIME ZONE 'Asia/Karachi')::date::text AS date,
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE t.status = 'completed') AS completed_count,
        COUNT(*) FILTER (WHERE t.status = 'skipped') AS skipped_count
      FROM queue_tokens t
      WHERE t.business_id = $1 AND ${dateSql} ${queueFilterSql}
      GROUP BY date
      ORDER BY date ASC
    `;
    const dailyRes = await pool.query(dailyQuery, queryParams);
    const dailyTrend = dailyRes.rows.map((r) => ({
      date: r.date,
      total: parseInt(r.total_count, 10) || 0,
      completed: parseInt(r.completed_count, 10) || 0,
      skipped: parseInt(r.skipped_count, 10) || 0,
    }));

    // 4. Queue-Wise Performance Comparison
    const queueWiseQuery = `
      SELECT
        q.id,
        q.name,
        q.prefix,
        q.status,
        q.avg_service_time AS target_service_time,
        COUNT(t.id) AS total_tokens,
        COUNT(t.id) FILTER (WHERE t.status = 'completed') AS completed_tokens,
        COUNT(t.id) FILTER (WHERE t.status = 'skipped') AS skipped_tokens,
        COUNT(t.id) FILTER (WHERE t.status = 'waiting') AS waiting_tokens,
        COALESCE(
          ROUND(
            AVG(EXTRACT(EPOCH FROM (t.called_at - t.created_at)) / 60)
            FILTER (WHERE t.called_at IS NOT NULL AND t.called_at >= t.created_at)::numeric,
            1
          ),
          0
        ) AS avg_wait_minutes,
        COALESCE(
          ROUND(
            AVG(EXTRACT(EPOCH FROM (t.completed_at - t.called_at)) / 60)
            FILTER (WHERE t.completed_at IS NOT NULL AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at)::numeric,
            1
          ),
          0
        ) AS avg_service_minutes
      FROM queues q
      LEFT JOIN queue_tokens t ON t.queue_id = q.id AND ${dateSql}
      WHERE q.business_id = $1
      GROUP BY q.id
      ORDER BY q.created_at ASC
    `;
    const queueWiseRes = await pool.query(queueWiseQuery, queryParams);
    const queuePerformance = queueWiseRes.rows.map((row) => {
      const qTotal = parseInt(row.total_tokens, 10) || 0;
      const qCompleted = parseInt(row.completed_tokens, 10) || 0;
      const qSkipped = parseInt(row.skipped_tokens, 10) || 0;
      return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        status: row.status,
        targetServiceTime: row.target_service_time,
        totalTokens: qTotal,
        completedTokens: qCompleted,
        skippedTokens: qSkipped,
        waitingTokens: parseInt(row.waiting_tokens, 10) || 0,
        completionRate: qTotal > 0 ? Math.round((qCompleted / qTotal) * 100) : 0,
        skipRate: qTotal > 0 ? Math.round((qSkipped / qTotal) * 100) : 0,
        avgWaitMinutes: parseFloat(row.avg_wait_minutes) || 0,
        avgServiceMinutes: parseFloat(row.avg_service_minutes) || 0,
      };
    });

    res.json({
      period: activePeriod,
      businessName: req.businessName,
      plan: {
        id: plan.id,
        name: plan.name,
        advancedAnalytics: plan.advancedAnalytics,
        canExportReports: plan.canExportReports,
      },
      summary: {
        totalCustomers,
        completedCustomers,
        waitingCustomers,
        servingCustomers,
        skippedCustomers,
        cancelledCustomers,
        completionRate,
        avgWaitTimeMinutes: avgWaitTime,
        avgServiceDurationMinutes: avgServiceDuration,
        peakBusinessHour: peakHour ? `${peakHour} (${peakCount} customers)` : 'No peak activity yet',
        peakCount,
      },
      hourlyDistribution,
      dailyTrend,
      queuePerformance,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/export (Premium only)
router.get('/export', requireAuth, requireRole('owner'), requirePlanReportsAccess, async (req, res, next) => {
  try {
    const plan = req.businessPlan;
    if (!plan.canExportReports) {
      return res.status(403).json({
        code: 'PREMIUM_REQUIRED',
        message: 'CSV and PDF exports are exclusively available on the Premium plan. Please upgrade to Premium to download reports.',
      });
    }

    const businessId = req.user.businessId;
    const { period = 'month', startDate, endDate, queueId } = req.query;

    const dateHelper = buildDateCondition(period, startDate, endDate, 't');
    let dateSql = dateHelper.condition;
    const queryParams = [businessId];

    if (dateHelper.isCustom) {
      dateSql = dateSql
        .replace('$START_DATE', `$${queryParams.length + 1}`)
        .replace('$END_DATE', `$${queryParams.length + 2}`);
      queryParams.push(dateHelper.params[0], dateHelper.params[1]);
    }

    let queueFilterSql = '';
    if (queueId && queueId !== 'all') {
      queryParams.push(queueId);
      queueFilterSql = `AND t.queue_id = $${queryParams.length}`;
    }

    // Fetch tokens log for export
    const exportQuery = `
      SELECT
        t.token_number,
        q.name AS queue_name,
        t.customer_name,
        t.customer_phone,
        t.status,
        t.created_at AT TIME ZONE 'Asia/Karachi' AS created_pkt,
        t.called_at AT TIME ZONE 'Asia/Karachi' AS called_pkt,
        t.completed_at AT TIME ZONE 'Asia/Karachi' AS completed_pkt,
        ROUND(EXTRACT(EPOCH FROM (t.called_at - t.created_at)) / 60)::int AS wait_time_min,
        ROUND(EXTRACT(EPOCH FROM (t.completed_at - t.called_at)) / 60)::int AS service_duration_min
      FROM queue_tokens t
      JOIN queues q ON q.id = t.queue_id
      WHERE t.business_id = $1 AND ${dateSql} ${queueFilterSql}
      ORDER BY t.created_at DESC
      LIMIT 1000
    `;
    const { rows } = await pool.query(exportQuery, queryParams);

    // Build CSV Content
    let csv = `"QueueLess Performance & Analytics Report"\n`;
    csv += `"Business:","${req.businessName}"\n`;
    csv += `"Report Period:","${period}"\n`;
    csv += `"Generated At (PKT):","${new Date().toLocaleString('en-US', { timeZone: 'Asia/Karachi' })}"\n`;
    csv += `"Total Records Exported:","${rows.length}"\n\n`;

    csv += `"Token Number","Queue Name","Customer Name","Phone","Status","Wait Time (mins)","Service Duration (mins)","Created (PKT)","Called (PKT)","Completed (PKT)"\n`;

    for (const r of rows) {
      const token = `"${r.token_number || ''}"`;
      const queue = `"${(r.queue_name || '').replace(/"/g, '""')}"`;
      const name = `"${(r.customer_name || '').replace(/"/g, '""')}"`;
      const phone = `"${r.customer_phone || ''}"`;
      const status = `"${r.status}"`;
      const waitTime = r.wait_time_min != null && r.wait_time_min >= 0 ? r.wait_time_min : '';
      const serviceTime = r.service_duration_min != null && r.service_duration_min >= 0 ? r.service_duration_min : '';
      const created = r.created_pkt ? `"${r.created_pkt.toISOString().replace('T', ' ').slice(0, 19)}"` : '""';
      const called = r.called_pkt ? `"${r.called_pkt.toISOString().replace('T', ' ').slice(0, 19)}"` : '""';
      const completed = r.completed_pkt ? `"${r.completed_pkt.toISOString().replace('T', ' ').slice(0, 19)}"` : '""';

      csv += `${token},${queue},${name},${phone},${status},${waitTime},${serviceTime},${created},${called},${completed}\n`;
    }

    const filename = `queueless_report_${period}_${Date.now()}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  } catch (err) {
    next(err);
  }
});

export default router;
