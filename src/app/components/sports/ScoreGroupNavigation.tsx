interface GroupTarget {
  id: string;
  section: string;
  label: string;
  count: number;
}

interface Props {
  groups: GroupTarget[];
  allCollapsed: boolean;
  allExpanded: boolean;
  onJump: (id: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

/** Non-sticky: keep the phone's pinned toolbar short while making long lists navigable. */
export function ScoreGroupNavigation({ groups, allCollapsed, allExpanded, onJump, onExpandAll, onCollapseAll }: Props) {
  if (!groups.length) return null;
  const buttonClass = 'min-h-11 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div role="group" aria-label="Match group navigation" className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface/30 p-3">
      <label className="min-w-0 flex-1 basis-full text-xs font-semibold text-text-secondary sm:basis-48">
        Jump to group · {groups.length} {groups.length === 1 ? 'group' : 'groups'}
        <select aria-label="Jump to group" value="" onChange={(event) => event.target.value && onJump(event.target.value)}
          className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <option value="">Choose a country or league…</option>
          {groups.map((group) => <option key={group.id} value={group.id}>
            {group.section} — {group.label} ({group.count})
          </option>)}
        </select>
      </label>
      <button type="button" disabled={allExpanded} onClick={onExpandAll} className={buttonClass}>Expand all groups</button>
      <button type="button" disabled={allCollapsed} onClick={onCollapseAll} className={buttonClass}>Collapse all groups</button>
    </div>
  );
}
