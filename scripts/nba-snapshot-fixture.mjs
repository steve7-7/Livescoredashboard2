// ESPN-shaped fixture server for verifying the build-time NBA snapshot
// (roadmap 3.3) without network access.
//
// The snapshot is best-effort: on a normal build it comes from the public NBA
// scoreboard, and when that is unreachable the prerender simply omits it. That
// makes the *rendered* path impossible to check in a CI or sandbox that blocks
// ESPN's API — so this server answers the same shape locally.
//
// Usage:
//   node scripts/nba-snapshot-fixture.mjs            # serves on 127.0.0.1:8788
//   NBA_SNAPSHOT_ENDPOINT=http://127.0.0.1:8788/board npm run build
//   …then check dist/nba-scores/index.html for the "NBA snapshot" section.
//
// The numbers are fixtures, not real games — they exist only to prove the
// section renders, escapes and stamps correctly.
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT || 8788);

const side = (homeAway, name, score) => ({
  homeAway,
  score,
  team: { shortDisplayName: name, displayName: name },
});

const event = ({ away, home, awayScore, homeScore, state, label, date }) => ({
  date,
  competitions: [
    {
      status: { type: { state, shortDetail: label } },
      competitors: [side('away', away, awayScore), side('home', home, homeScore)],
    },
  ],
});

// Today: one finished game plus two still to come.
const today = {
  events: [
    event({
      away: 'Boston Celtics',
      home: 'New York Knicks',
      awayScore: '112',
      homeScore: '104',
      state: 'post',
      label: 'Final',
      date: '2026-10-08T02:00:00Z',
    }),
    event({
      away: 'Utah Jazz',
      home: 'Denver Nuggets',
      state: 'pre',
      label: '9:00 PM',
      date: '2026-10-09T01:00:00Z',
    }),
    event({
      away: 'Miami Heat',
      home: 'Orlando Magic',
      state: 'pre',
      label: '7:30 PM',
      date: '2026-10-08T23:30:00Z',
    }),
  ],
};

// "Yesterday" is whatever day the build asks for; the fixtures are timeless.
const yesterday = {
  events: [
    event({
      away: 'Los Angeles Lakers',
      home: 'Golden State Warriors',
      awayScore: '99',
      homeScore: '121',
      state: 'post',
      label: 'Final',
      date: '2026-10-08T02:30:00Z',
    }),
    event({
      away: 'Phoenix Suns',
      home: 'Dallas Mavericks',
      awayScore: '104',
      homeScore: '110',
      state: 'post',
      label: 'Final/OT',
      date: '2026-10-08T01:00:00Z',
    }),
  ],
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
  const payload = url.searchParams.has('dates') ? yesterday : today;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`NBA snapshot fixture server on http://127.0.0.1:${PORT}/board`);
});
