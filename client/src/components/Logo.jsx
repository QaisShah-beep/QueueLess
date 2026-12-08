import { Link } from 'react-router-dom';

export default function Logo({ className = '' }) {
  return (
    <Link to="/" className={`flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-slate-900 ${className}`} aria-label="QueueLess home">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 shadow-sm">
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="#fff" aria-hidden="true">
          <path d="M5 5h9v9H5zM18 5h9v9h-9zM5 18h9v9H5zM20 20h3v3h-3zM24 24h3v3h-3z" />
        </svg>
      </span>
      Queue<span className="text-indigo-600">Less</span>
    </Link>
  );
}
