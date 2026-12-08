export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    price: 'Rs. 0',
    priceNumber: 0,
    currency: 'PKR',
    period: '/month',
    maxActiveQueues: 5,
    maxQueues: 5,
    maxTokensPerDay: 50,
    maxBranches: 1,
    advancedStaffManagement: false,
    multiBranch: false,
    canAccessReports: false,
    canExportReports: false,
    advancedAnalytics: false,
    description: 'For small counters and getting started with digital queues.',
    features: [
      '1 branch with basic staff management',
      'Up to 5 active queues',
      '50 tokens per day (Resets at 12:00 AM PKT)',
      'QR code for counters & standees',
      'Live wait times & status updates',
      'Real-time customer tracking',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 'Rs. 999',
    priceNumber: 999,
    currency: 'PKR',
    period: '/month',
    maxActiveQueues: 10,
    maxQueues: 10,
    maxTokensPerDay: 150,
    maxBranches: 1,
    advancedStaffManagement: true,
    multiBranch: false,
    canAccessReports: true,
    canExportReports: false,
    advancedAnalytics: false,
    description: 'For growing businesses with busy daily counters and operational reporting.',
    featured: true,
    features: [
      '1 branch with advanced staff & counter assignments',
      'Granular staff permissions & activity logs',
      'Up to 10 active queues',
      '150 tokens per day (Resets at 12:00 AM PKT)',
      'Daily, weekly & monthly reports',
      'Average wait & service durations',
      'Peak business hours analytics',
    ],
  },
  premium: {
    id: 'premium',
    name: 'Premium',
    price: 'Rs. 1,999',
    priceNumber: 1999,
    currency: 'PKR',
    period: '/month',
    maxActiveQueues: 20,
    maxQueues: 20,
    maxTokensPerDay: 300,
    maxBranches: null,
    advancedStaffManagement: true,
    multiBranch: true,
    canAccessReports: true,
    canExportReports: true,
    advancedAnalytics: true,
    description: 'For multi-branch centers requiring deep analytics and branch-wise insights.',
    features: [
      'Unlimited branches & multi-branch switching',
      'Branch-wise performance stats & comparisons',
      'Advanced staff & branch/counter assignments',
      'Up to 20 active queues',
      '300 tokens per day (Resets at 12:00 AM PKT)',
      'Queue-wise reports, CSV & PDF exports',
      'Priority live updates & support',
    ],
  },
};

export function getPlan(planId) {
  return PLANS[planId?.toLowerCase()] || PLANS.free;
}

export function getEffectivePlan(planId, subscriptionStatus = 'active') {
  if (subscriptionStatus && subscriptionStatus !== 'active') {
    return PLANS.free;
  }
  return getPlan(planId);
}
