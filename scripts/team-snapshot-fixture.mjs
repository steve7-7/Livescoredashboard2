// ESPN-shaped fixture server for verifying the build-time club snapshot
// without network access.
//
// The club snapshot is best-effort: on a normal build it comes from ESPN's
// public site API, and when that is unreachable the prerender simply omits it.
// That makes the *rendered* path impossible to check in a CI or sandbox that
// blocks ESPN — which is exactly the environment where "did the club pages get
// their results and headlines?" needs answering before a merge. So this server
// answers the same shapes locally, for every club in the registry.
//
// Usage:
//   node scripts/team-snapshot-fixture.mjs           # serves on 127.0.0.1:8789
//   TEAM_SNAPSHOT_ENDPOINT=http://127.0.0.1:8789 npm run build
//   …then check dist/team/arsenal/index.html for the club's results, fixtures
//   and headlines.
//
// Every value below is a fixture, not a real scoreline. The club names are
// deliberately derived from the team id so a fixture document can never be
// mistaken for live data.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const PORT = Number(process.env.PORT || 8789);

// The registry is the source of truth for which clubs exist and how they are
// split across leagues — parsed as text because this script runs on plain node,
// without the TypeScript loader the app's tests use.
const registrySource = readFileSync(new URL('../src/app/data/teamHubs.ts', import.meta.url), 'utf8');
const hubs = [...registrySource.matchAll(
  /slug:\s*'([^']+)'[\s\S]*?espnTeamId:\s*'([^']+)'[\s\S]*?leagueSlug:\s*'([^']+)'/g,
)].map(([, slug, id, leagueSlug]) => ({ slug, id, leagueSlug }));

if (hubs.length === 0) {
  console.error('Could not parse any clubs out of src/app/data/teamHubs.ts');
  process.exit(1);
}

/** "paris-saint-germain" → "Paris Saint Germain", the way a feed would name it. */
const titleCase = (slug) => slug.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(' ');

const hubById = new Map(hubs.map((hub) => [hub.id, hub]));

/**
 * A club's real display name, from the registry slug.
 *
 * The names matter to the fixture's purpose: the whole point of the snapshot is
 * that two club pages no longer read the same, so the fixture has to vary the
 * same way a real feed does — by naming the club and its opponents.
 */
const clubName = (id) => titleCase(hubById.get(id)?.slug ?? `club-${id}`);

/** The club's next league rival, so each page names different opponents. */
function rivalFor(id, step) {
  const hub = hubById.get(id);
  if (!hub) return { id: `${id}90`, name: `Fixture Rival ${step}` };
  const league = hubs.filter((entry) => entry.leagueSlug === hub.leagueSlug);
  const index = league.findIndex((entry) => entry.id === id);
  const rival = league[(index + step + 1) % league.length] ?? league[0];
  return { id: rival.id === id ? `${id}9` : rival.id, name: titleCase(rival.slug) };
}

const competitor = (homeAway, id, name, score) => ({
  homeAway,
  score: score === undefined ? '' : score,
  team: { id, displayName: name, shortDisplayName: name },
});

/** Two finished games (a win and a loss) plus two still to come. */
function scheduleFor(id) {
  const events = [
    { homeAway: 'home', score: '3', date: '2026-10-25T14:00:00Z', state: 'post', other: '0' },
    { homeAway: 'away', score: '0', date: '2026-10-18T14:00:00Z', state: 'post', other: '2' },
    { homeAway: 'home', score: undefined, date: '2026-11-01T16:30:00Z', state: 'pre', other: undefined },
    { homeAway: 'away', score: undefined, date: '2026-11-08T15:00:00Z', state: 'pre', other: undefined },
  ];

  return {
    events: events.map((entry, index) => {
      const club = { id, name: clubName(id) };
      const other = rivalFor(id, index);
      const home = entry.homeAway === 'home' ? club : other;
      const away = entry.homeAway === 'home' ? other : club;
      const homeScore = entry.homeAway === 'home' ? entry.score : entry.other;
      const awayScore = entry.homeAway === 'home' ? entry.other : entry.score;

      return {
        date: entry.date,
        competitions: [
          {
            status: { type: { state: entry.state, completed: entry.state === 'post' } },
            competitors: [
              competitor('home', home.id, home.name, homeScore),
              competitor('away', away.id, away.name, awayScore),
            ],
          },
        ],
      };
    }),
  };
}

/** Two stories per club, each tagged with that club's ESPN id. */
function newsFor(leagueSlug) {
  const clubs = hubs.filter((hub) => hub.leagueSlug === leagueSlug);
  const articles = clubs.flatMap((hub, index) => {
    const club = clubName(hub.id);
    const rival = rivalFor(hub.id, 1).name;
    return [
      {
        headline: `${club} eye January reinforcements after ${rival} draw`,
        description: `Fixture standfirst about ${club} and their plans following the ${rival} result.`,
        published: `2026-10-26T0${index % 9}:00:00Z`,
        links: { web: { href: `https://www.espn.com/fixture/${hub.slug}/a` } },
        categories: [{ type: 'team', team: { id: hub.id } }],
      },
      {
        headline: `${club} injury update ahead of ${rival} fixture`,
        description: `A second fixture standfirst covering the ${club} squad news.`,
        published: `2026-10-24T0${index % 9}:00:00Z`,
        links: { web: { href: `https://www.espn.com/fixture/${hub.slug}/b` } },
        categories: [{ type: 'team', team: { id: hub.id } }],
      },
    ];
  });
  return { articles };
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const schedule = url.pathname.match(/\/teams\/([^/]+)\/schedule$/);
  if (schedule) {
    res.end(JSON.stringify(scheduleFor(schedule[1])));
    return;
  }

  if (/\/news$/.test(url.pathname)) {
    // .../<sport>/<leagueSlug>/news
    const segments = url.pathname.split('/').filter(Boolean);
    const leagueSlug = segments[segments.length - 2];
    res.end(JSON.stringify(newsFor(leagueSlug)));
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'not a fixture route', path: url.pathname }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Club snapshot fixture listening on http://127.0.0.1:${PORT} (${hubs.length} clubs)`);
});
