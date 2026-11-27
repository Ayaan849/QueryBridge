import type { LucideIcon } from 'lucide-react';

export type StatsCardColor =
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'sky'
  | 'rose'
  | 'purple'
  | 'slate';

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  color?: StatsCardColor | string;
  subtitle?: string;
}

const COLOR_STYLES: Record<string, { bg: string; text: string }> = {
  indigo: { bg: 'bg-indigo-50', text: 'text-indigo-600' },
  emerald: { bg: 'bg-emerald-50', text: 'text-emerald-600' },
  green: { bg: 'bg-emerald-50', text: 'text-emerald-600' },
  amber: { bg: 'bg-amber-50', text: 'text-amber-600' },
  yellow: { bg: 'bg-amber-50', text: 'text-amber-600' },
  sky: { bg: 'bg-sky-50', text: 'text-sky-600' },
  blue: { bg: 'bg-sky-50', text: 'text-sky-600' },
  rose: { bg: 'bg-rose-50', text: 'text-rose-600' },
  red: { bg: 'bg-rose-50', text: 'text-rose-600' },
  purple: { bg: 'bg-purple-50', text: 'text-purple-600' },
  slate: { bg: 'bg-slate-100', text: 'text-slate-600' },
};

export default function StatsCard({
  title,
  value,
  icon: Icon,
  color = 'indigo',
  subtitle,
}: StatsCardProps) {
  const palette = COLOR_STYLES[color] ?? COLOR_STYLES.indigo;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-500">{title}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-gray-900 tabular-nums">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 truncate text-xs text-gray-400">{subtitle}</p>
          )}
        </div>
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${palette.bg} ${palette.text}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
