import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, Newspaper } from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { ALL_CLUB_HUBS, teamNewsPath, type TeamHub } from '../data/teamHubs';
import { setPageMeta } from '@/utils/seoMeta';

/**
 * The club index: /teams → every club hub we cover.
 *
 * This page exists for the crawl graph as much as for readers. Before it, the
 * thirty `/team/*` pages had no inbound internal links at all — nothing on the
 * site pointed at them except `sitemap.xml` — which is why Search Console kept
 * them in "Discovered – currently not indexed". One hub that links to every
 * club, itself linked from the shared link block on every prerendered page,
 * gives each club page a real inbound link.
 *
 * The order comes from `ALL_CLUB_HUBS` (league order, top clubs first), so the
 * registry stays the single source of truth: adding a club there adds it to the
 * route table, the sitemap, the prerender and this page at once.
 */

/** One league's clubs, in registry order. */
interface LeagueGroup {
  key: string;
  label: string;
  clubs: TeamHub[];
}

/** Group indexable clubs by league, preserving first-seen order. */
export function groupClubsByLeague(hubs: TeamHub[]): LeagueGroup[] {
  const groups: LeagueGroup[] = [];
  const byKey = new Map<string, LeagueGroup>();

  for (const hub of hubs) {
    if (hub.indexable === false) continue;
    const key = `${hub.sportPath}/${hub.leagueSlug}`;
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: hub.leagueLabel, clubs: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.clubs.push(hub);
  }

  return groups;
}

function ClubCard({ club }: { club: TeamHub }) {
  return (
    <Link
      to={teamNewsPath(club.slug)}
      className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-accent/40 hover:bg-surface-raised"
    >
      <img
        src={club.crest}
        alt=""
        className="mt-0.5 h-8 w-8 shrink-0 object-contain"
        loading="lazy"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground group-hover:text-accent">
          {club.name}
        </span>
        <span className="mt-1 block text-xs leading-5 text-text-secondary">{club.blurb}</span>
      </span>
    </Link>
  );
}

export function TeamsIndexPage() {
  useEffect(() => {
    setPageMeta('teams');
  }, []);

  const { hash } = useLocation();
  const [search, setSearch] = useState('');
  const [sport, setSport] = useState('all');
  const [league, setLeague] = useState('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const prefix = '#league-';
    if (hash.startsWith(prefix)) {
      const key = hash.slice(prefix.length);
      setExpanded(current => ({...current, [key]: true}));
    }
  }, [hash]);
  const groups = useMemo(() => groupClubsByLeague(ALL_CLUB_HUBS), []);
  const total = groups.reduce((sum, group) => sum + group.clubs.length, 0);
  const sportLabels: Record<string, string> = { soccer: 'Football', basketball: 'Basketball', football: 'NFL' };
  const sports = [...new Set(groups.map(group => group.clubs[0].sportPath))];
  const leagueOptions = groups.filter(group => sport === 'all' || group.clubs[0].sportPath === sport);
  const query = search.trim().toLocaleLowerCase();
  const filtering = Boolean(query || sport !== 'all' || league !== 'all');
  const visibleGroups = groups
    .filter(group => (sport === 'all' || group.clubs[0].sportPath === sport) && (league === 'all' || group.key === league))
    .map(group => ({ ...group, clubs: group.clubs.filter(club =>
      !query || [club.name, club.shortName, club.abbr].some(value => value.toLocaleLowerCase().includes(query))
    ) })).filter(group => group.clubs.length > 0);
  const shown = visibleGroups.reduce((sum, group) => sum + group.clubs.length, 0);
  const clearFilters = () => { setSearch(''); setSport('all'); setLeague('all'); };


  return (
    <PageContainer>
      <header className="border-b border-border pb-6">
        <p className="section-title text-xs text-accent">Club hubs</p>
        <h1 className="mt-2 font-display text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
          All club news
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-text-secondary">
          {total > 0 ? `${total} clubs` : 'Every club we cover'}, each with its own page: the
          club&apos;s latest headlines from ESPN, its recent results and its next fixtures in one
          place.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to="/sports-news"
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
          >
            <Newspaper className="h-4 w-4" aria-hidden="true" />
            All sports news
          </Link>
          <Link
            to="/football-live-scores"
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/40"
          >
            Football scores
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <section aria-label="Find a team" className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-semibold text-foreground">
            Search teams
            <input type="search" value={search} onChange={event => { setSearch(event.target.value); setExpanded({}); }}
              placeholder="Team name or abbreviation"
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-card px-3 text-foreground" />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Sport
            <select value={sport} onChange={event => { setSport(event.target.value); setLeague('all'); setExpanded({}); }}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-card px-3 text-foreground">
              <option value="all">All sports</option>
              {sports.map(value => <option key={value} value={value}>{sportLabels[value] ?? value}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-foreground">
            League
            <select value={league} onChange={event => { setLeague(event.target.value); setExpanded({}); }}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-card px-3 text-foreground">
              <option value="all">All leagues</option>
              {leagueOptions.map(group => <option key={group.key} value={group.key}>{group.label}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <p role="status" className="text-sm text-muted-foreground">Showing {shown} of {total} teams</p>
          {filtering && <button type="button" onClick={clearFilters} className="min-h-11 text-sm font-semibold text-accent underline">Clear filters</button>}
        </div>
        {shown === 0 && <p className="text-sm text-muted-foreground">No teams match your filters. Try another name, sport, or league.</p>}
      </section>

      {visibleGroups.map((group) => (
        <section key={group.key} className="mt-10" aria-labelledby={`league-${group.key}`}>
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id={`league-${group.key}`}
              className="font-display text-xl font-semibold uppercase tracking-wide text-foreground"
            >
              {group.label}
            </h2>
            <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm text-foreground sm:hidden"
              aria-expanded={expanded[group.key] ?? filtering}
              aria-controls={`clubs-${group.key}`}
              onClick={() => setExpanded(current => ({...current, [group.key]: !(current[group.key] ?? filtering)}))}
              aria-label={`${(expanded[group.key] ?? filtering) ? 'Collapse' : 'Expand'} ${group.label}`}>
              {(expanded[group.key] ?? filtering) ? '−' : '+'}
            </button>
            <span className="text-xs text-muted-foreground">
              {group.clubs.length} {group.clubs.length === 1 ? 'club' : 'clubs'}
            </span>
          </div>
          <div id={`clubs-${group.key}`} className={`mt-4 gap-3 sm:grid-cols-2 lg:grid-cols-3 ${(expanded[group.key] ?? filtering) ? 'grid' : 'hidden sm:grid'}`}>
            {group.clubs.map((club) => (
              <ClubCard key={club.slug} club={club} />
            ))}
          </div>
        </section>
      ))}

      <section className="mt-12 rounded-xl border border-border bg-card p-6 sm:p-8">
        <h2 className="text-2xl font-semibold text-foreground">How club pages work</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">
          Every club page pulls its headlines from ESPN&apos;s public news feed and, where the feed
          tags a story with the club, files it under that club. Each story links through to the
          original publisher rather than being rewritten here. Results and fixtures come from the
          same public schedule feed the match center uses.
        </p>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">
          Do not see your club yet? Coverage grows league by league — start with the{' '}
          <Link to="/sports-news" className="text-accent underline underline-offset-4">
            sports news hub
          </Link>{' '}
          or the{' '}
          <Link to="/matches" className="text-accent underline underline-offset-4">
            match center
          </Link>
          .
        </p>
      </section>
    </PageContainer>
  );
}

export default TeamsIndexPage;
