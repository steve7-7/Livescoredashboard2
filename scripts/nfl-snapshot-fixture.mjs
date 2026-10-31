// ESPN-shaped fixture server for verifying the build-time NFL snapshot without
// network access.
//
// The snapshot is best-effort: on a normal build it comes from the public NFL
// scoreboard, and when that is unreachable the prerender simply omits it. That
// makes the *rendered* path impossible to check in CI or a sandbox that blocks
// ESPN's API — so this server answers the same shape locally.
//
// Usage:
//   node scripts/nfl-snapshot-fixture.mjs            # serves on 127.0.0.1:8789
//   NFL_SNAPSHOT_ENDPOINT=http://127.0.0.1:8789/board npm run build
//   …then check dist/nfl-scores/index.html for the "NFL Week 8 snapshot".
//
// The numbers are fixtures, not real games — they exist only to prove the
// section renders, escapes, sorts and stamps correctly.
//
// One thing it deliberately reproduces: the board is the *current week*, so it
// holds finals, a game in progress and fixtures not yet kicked off in the same
// payload. That is the shape the parser has to handle.
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT || 8789);

const side = (homeAway, name, score) => ({
  homeAway,
  score,
  team: { shortDisplayName: name, displayName: name },
});

const event = ({ id, away, home, awayScore, homeScore, state, label, date }) => ({
  // ESPN event ids are what the `SportsEvent` `@id`s key on, so the fixture
  // carries them too — the markup has to be stable between the build and the
  // hydrated page.
  id,
  date,
  competitions: [
    {
      date,
      status: { type: { state, shortDetail: label } },
      competitors: [side('away', away, awayScore), side('home', home, homeScore)],
    },
  ],
});

const payload = {
  leagues: [
    {
      id: '28',
      name: 'National Football League',
      abbreviation: 'NFL',
      calendar: [
        {
          label: 'Preseason',
          value: '1',
          entries: [{ label: 'Preseason Week 1', value: '1' }],
        },
        {
          label: 'Regular Season',
          value: '2',
          entries: [
            { label: 'Week 7', value: '7' },
            { label: 'Week 8', value: '8' },
            { label: 'Week 9', value: '9' },
          ],
        },
        {
          label: 'Postseason',
          value: '3',
          entries: [{ label: 'Wild Card', value: '1' }],
        },
      ],
    },
  ],
  season: { year: 2026, type: 2 },
  week: {
    number: 8,
    teamsOnBye: [
      { shortDisplayName: 'Bills', name: 'Bills' },
      { shortDisplayName: 'Chargers', name: 'Chargers' },
      { shortDisplayName: 'Commanders', name: 'Commanders' },
      { shortDisplayName: 'Jaguars', name: 'Jaguars' },
    ],
  },
  events: [
    // A final, oldest of the two.
    event({
      id: '401873001',
      away: 'Philadelphia Eagles',
      home: 'Dallas Cowboys',
      awayScore: '21',
      homeScore: '38',
      state: 'post',
      label: 'Final',
      date: '2026-10-26T00:20:00Z',
    }),
    // A final, newer — must sort first.
    event({
      id: '401873002',
      away: 'Seattle Seahawks',
      home: 'Kansas City Chiefs',
      awayScore: '20',
      homeScore: '3',
      state: 'post',
      label: 'Final',
      date: '2026-10-27T00:15:00Z',
    }),
    // In progress: listed under the build stamp, with the clock it showed then.
    event({
      id: '401873003',
      away: 'Detroit Lions',
      home: 'Green Bay Packers',
      awayScore: '13',
      homeScore: '10',
      state: 'in',
      label: 'Q3 8:42',
      date: '2026-10-28T00:15:00Z',
    }),
    // Two still to come — the later first in the payload, so sorting is proven.
    event({
      id: '401873004',
      away: 'Notre Dame Fighting Irish',
      home: 'Navy Midshipmen',
      state: 'pre',
      label: '12:00 PM',
      date: '2026-10-31T16:00:00Z',
    }),
    event({
      id: '401873005',
      away: 'New York Giants',
      home: 'Washington Commanders',
      state: 'pre',
      label: '1:00 PM',
      date: '2026-10-29T17:00:00Z',
    }),
  ],
};

const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`NFL snapshot fixture server on http://127.0.0.1:${PORT}/board`);
});
