import React, { useMemo, useState } from "react";
import { nflCompetitions as defaultCompetitions, nflCountries as defaultCountries, nflGames as defaultGames, nflStandings as defaultStandings, nflLeaders as defaultLeaders, nflStats as defaultStats } from "./sportsData";
import { CenterBadge, DayStrip, FilterBar, GamesPanel, Leaders, LeagueRail, LiveScorePanel, Panel, PlayerDetails, ScoreCard, Spotlight, StandingsTable, StatsGrid, seasonLabel } from "./Shared";

/** NFL leaders are seasonal totals; the card's stat strip needs a short unit. */
const UNITS = {
  "Passing yards": "YDS",
  "Rushing yards": "YDS",
  "Receiving yards": "YDS",
  Sacks: "SCK",
};
const unitFor = (player) =>
  UNITS[player.metric] ?? (/^[A-Z][A-Za-z0-9% ]{0,9}$/.test(player.metric ?? "") ? player.metric : (player.metric ?? "").split(/\s+/).map((word) => word[0]).join("").toUpperCase());

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

export default function NFLPage({
  games = defaultGames, competitions = defaultCompetitions, countries = defaultCountries,
  standings = defaultStandings, leaders = defaultLeaders, stats = defaultStats,
  source = "demo", regions, conferences, onSelectDay,
  lastUpdated = "Demo data · connect API for live updates"
}) {
  const [competition, setCompetition] = useState("all");
  const [country, setCountry] = useState("All countries");
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [conference, setConference] = useState("All conferences");
  const [day, setDay] = useState(() => dayKey(new Date()));

  const days = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 10 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + index - 4);
      return {
        key: dayKey(date),
        day: date.getDate(),
        weekday: date.toLocaleDateString("en-GB", { weekday: "short" }),
        label: date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
      };
    });
  }, []);
  const todayKey = days[4].key;

  const filtered = useMemo(() => games.filter(g =>
    (competition === "all" || g.competitionId === competition) &&
    (country === "All countries" || (country === "International games" ? g.country !== "United States" : g.country === country)) &&
    (conference === "All conferences" || g.conference === conference) &&
    (status === "ALL" || g.status === status) &&
    `${g.home} ${g.away} ${g.competition}`.toLowerCase().includes(search.toLowerCase())
  ), [games, competition, country, conference, status, search]);

  const featured = filtered.find(g => g.status === "LIVE") ?? filtered[0];
  // The demonstration set is "today's" fixtures; another matchday is honestly empty.
  const matchday = filtered.filter(g => source === "demo" ? day === todayKey : g.dateKey === day).slice(0, 3);
  const activeDay = days.find(d => d.key === day) ?? days[4];

  return <div className="sh-page">
    <div className="sh-heading"><div><div className="sh-eyebrow">American football · United States</div><h1 className="sh-title">NFL Center</h1><div className="sh-subtitle">Track NFL matchups, AFC and NFC standings, weekly fixtures, playoff races and player performance.</div></div><div className="sh-heading-meta"><CenterBadge sport="NFL"/><div className="sh-updated">Updated: {lastUpdated}</div></div></div>

    <div className="sh-dash">
      <LeagueRail
        competitions={competitions}
        activeCompetition={competition}
        onSelectCompetition={setCompetition}
        countries={countries}
        activeCountry={country}
        onSelectCountry={setCountry}
      />

      <div className="sh-dash-main">
        <Spotlight sport="american-football" game={featured} source={source} quarterMinutes={15}/>
        <LiveScorePanel season={seasonLabel()} icon="🏈">
          <DayStrip days={days} activeKey={day} onSelect={key => { setDay(key); onSelectDay?.(key); }}/>
          {matchday.length
            ? <div className="sh-scards">{matchday.map(g => <ScoreCard key={g.id} game={g}/>)}</div>
            : <div className="sh-empty">{source === "loading" ? "Loading fixtures…" : source === "error" ? "Fixtures are unavailable for this date. Choose another date or try again shortly." : <>No {source === "demo" ? "demonstration " : ""}fixtures on {activeDay.label}.</>}</div>}
        </LiveScorePanel>
      </div>

      <div className="sh-players-col">
        <PlayerDetails players={leaders} unit={unitFor} profileBase="/nfl"/>
      </div>
    </div>

    <section className="sh-board" aria-labelledby="sh-board-title">
      <div className="sh-section-head">
        <h2 className="sh-section-title" id="sh-board-title">Match board</h2>
        <span className="sh-section-note">{filtered.length} of {games.length} matches</span>
      </div>
      <FilterBar competitions={competitions} countries={countries} competition={competition} setCompetition={setCompetition} country={country} setCountry={setCountry} status={status} setStatus={setStatus} search={search} setSearch={setSearch}
        extra={<select className="sh-select" value={conference} onChange={e=>setConference(e.target.value)} aria-label="Filter conference"><option>All conferences</option>{(conferences ?? ["AFC", "NFC"]).map(c => <option key={c}>{c}</option>)}</select>}
      />
      <div className="sh-grid">
        <div className="sh-main-col">
          <GamesPanel source={source} games={filtered} title="NFL scores & fixtures"/>
          <StandingsTable groups={standings} nfl/>
        </div>
        <aside className="sh-side-col">
          <StatsGrid stats={stats}/>
          <Leaders leaders={leaders} title="Player statistics leaders"/>
          <Panel title="NFL structure" note="League format"><div className="sh-stats">
            {[["AFC","16 teams"],["NFC","16 teams"],["Divisions","8 total"],["Teams / division","4 each"]].map(([a,b])=><div className="sh-stat" key={a}><div className="sh-stat-label">{a}</div><div className="sh-stat-value">{b}</div><div className="sh-stat-foot">NFL competition structure</div></div>)}
          </div><div className="sh-footnote">NFL regular season, playoffs and Super Bowl are stages/events within the NFL, not separate professional leagues.</div></Panel>
        </aside>
      </div>
    </section>
  </div>;
}
