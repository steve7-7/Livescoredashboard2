import { useState } from 'react';
import { Filter, X } from 'lucide-react';

export interface PredictionFilterOptions {
  sport?: string;
  confidence?: 'all' | 'high' | 'medium' | 'low';
  timeRange?: 'today' | 'tomorrow' | 'week';
  sortBy?: 'confidence' | 'recent' | 'odds';
  savedOnly?: boolean;
}

interface PredictionFiltersProps {
  options: PredictionFilterOptions;
  onChange: (options: PredictionFilterOptions) => void;
  showAdvanced?: boolean;
}

const SPORTS = ['all', 'football', 'basketball', 'cricket', 'tennis'];
const CONFIDENCE_LEVELS = [
  { id: 'all', label: 'All levels' },
  { id: 'high', label: 'High (70%+)', min: 70 },
  { id: 'medium', label: 'Medium (50–70%)', min: 50, max: 70 },
  { id: 'low', label: 'Low (<50%)', max: 50 },
];
const TIME_RANGES = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week', label: 'This week' },
];
const SORT_OPTIONS = [
  { id: 'confidence', label: 'Confidence' },
  { id: 'recent', label: 'Latest added' },
  { id: 'odds', label: 'Best odds' },
];

function Chip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        active
          ? 'bg-accent text-background'
          : 'border border-border bg-surface text-foreground hover:bg-surface-raised'
      }`}
    >
      {children}
    </button>
  );
}

export function PredictionFilters({
  options,
  onChange,
  showAdvanced = true,
}: PredictionFiltersProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const updateOption = <K extends keyof PredictionFilterOptions>(
    key: K,
    value: PredictionFilterOptions[K]
  ) => {
    onChange({ ...options, [key]: value });
  };

  const hasActiveFilters =
    options.sport !== 'all' ||
    options.confidence !== 'all' ||
    options.timeRange ||
    options.savedOnly;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-raised"
        >
          <Filter className="h-4 w-4" />
          Filters
          {hasActiveFilters && (
            <span className="ml-1 rounded-full bg-accent/20 px-2 py-0.5 text-xs font-semibold text-accent">
              Active
            </span>
          )}
        </button>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() =>
              onChange({
                sport: 'all',
                confidence: 'all',
                timeRange: undefined,
                sortBy: 'confidence',
                savedOnly: false,
              })
            }
            className="inline-flex items-center gap-1 px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      {isExpanded && showAdvanced && (
        <div className="space-y-4 rounded-lg border border-border bg-card p-4">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sport
            </p>
            <div className="flex flex-wrap gap-2">
              {SPORTS.map((sport) => (
                <Chip key={sport} active={options.sport === sport} onClick={() => updateOption('sport', sport)}>
                  {sport.charAt(0).toUpperCase() + sport.slice(1)}
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Confidence
            </p>
            <div className="flex flex-wrap gap-2">
              {CONFIDENCE_LEVELS.map((level) => (
                <Chip
                  key={level.id}
                  active={options.confidence === level.id}
                  onClick={() =>
                    updateOption('confidence', level.id as PredictionFilterOptions['confidence'])
                  }
                >
                  {level.label}
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Time range
            </p>
            <div className="flex flex-wrap gap-2">
              {TIME_RANGES.map((range) => (
                <Chip
                  key={range.id}
                  active={options.timeRange === range.id}
                  onClick={() =>
                    updateOption(
                      'timeRange',
                      options.timeRange === range.id ? undefined : (range.id as PredictionFilterOptions['timeRange'])
                    )
                  }
                >
                  {range.label}
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sort by
            </p>
            <div className="flex flex-wrap gap-2">
              {SORT_OPTIONS.map((sort) => (
                <Chip
                  key={sort.id}
                  active={options.sortBy === sort.id}
                  onClick={() => updateOption('sortBy', sort.id as PredictionFilterOptions['sortBy'])}
                >
                  {sort.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              role="switch"
              aria-checked={!!options.savedOnly}
              onClick={() => updateOption('savedOnly', !options.savedOnly)}
              className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${
                options.savedOnly ? 'bg-accent' : 'bg-surface-raised'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 translate-y-0.5 transform rounded-full bg-foreground transition-transform ${
                  options.savedOnly ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span className="text-sm text-foreground">Saved only</span>
          </div>
        </div>
      )}
    </div>
  );
}
