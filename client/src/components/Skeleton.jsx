export function SkeletonBox({ className = '' }) {
  return <div className={`skeleton rounded-xl ${className}`} aria-hidden="true" />;
}

export function StatCardsSkeleton({ count = 3 }) {
  return (
    <div className={`grid grid-cols-1 gap-4 sm:grid-cols-${Math.min(count, 4)}`}>
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <SkeletonBox className="h-3.5 w-24" />
            <SkeletonBox className="h-8 w-8 rounded-lg" />
          </div>
          <SkeletonBox className="h-8 w-20" />
          <SkeletonBox className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
          <div className="flex justify-between">
            <div className="space-y-2">
              <SkeletonBox className="h-4 w-36" />
              <SkeletonBox className="h-3 w-48" />
            </div>
            <SkeletonBox className="h-5 w-16 rounded-full" />
          </div>
          <SkeletonBox className="h-16 w-full" />
          <div className="flex justify-between pt-2">
            <SkeletonBox className="h-7 w-24" />
            <SkeletonBox className="h-7 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableRowsSkeleton({ rows = 5 }) {
  return (
    <div className="space-y-3 py-2">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/50 p-3.5">
          <div className="flex items-center gap-3 flex-1">
            <SkeletonBox className="h-9 w-9 rounded-xl shrink-0" />
            <div className="space-y-2 flex-1">
              <SkeletonBox className="h-3.5 w-40" />
              <SkeletonBox className="h-3 w-56" />
            </div>
          </div>
          <SkeletonBox className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}
