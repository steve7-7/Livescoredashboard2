import React, { useMemo, useState } from "react";
import { basketballCompetitions as defaultCompetitions, basketballCountries as defaultCountries, basketballGames as defaultGames, basketballStandings as defaultStandings, basketballLeaders as defaultLeaders, basketballStats as defaultStats } from "./sportsData";
import { CenterBadge, DayStrip, FilterBar, GamesPanel, Leaders, LeagueRail, LiveScorePanel, Panel, PlayerDetails, ScoreCard, Spotlight, StandingsTable, StatsGrid, seasonLabel } from "./Shared";

/** "Points per game" → PPG, so a card's stat strip stays legible. */
const UNITS = {
  "Points per game": "PPG",
  "Rebounds per game": "RPG",
  "Assists per game": "APG",
  "Blocks per game": "BPG",
};
const unitFor = (player) =>
  UNITS[player.metric] ?? (/^[A-Z][A-Za-z0-9% ]{0,9}$/.test(player.metric ?? "") ? player.metric : (player.metric ?? "").split(/\s+/).map((word) => word[0]).join("").toUpperCase());

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

export default function BasketballPage({
  games = defaultGames, competitions = defaultCompetitions, countries = defaultCountries,
  standings = defaultStandings, leaders = defaultLeaders, stats = defaultStats,
  source = "demo", regions, conferences, onSelectDay,
  lastUpdated = "Demo data · connect API for live updates"
}) {
  const [competition, setCompetition] = useState("all");
  const [country, setCountry] = useState("All countries");
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("All regions");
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

  // A game has a country, not a region: the region filter resolves through the
  // competition the game belongs to.
  const regionOf = useMemo(() => new Map(competitions.map(c => [c.id, c.region])), [competitions]);

  const filtered = useMemo(() => games.filter(g =>
    (competition === "all" || g.competitionId === competition) &&
    (country === "All countries" || g.country === country) &&
    (region === "All regions" || regionOf.get(g.competitionId) === region) &&
    (status === "ALL" || g.status === status) &&
    `${g.home} ${g.away} ${g.competition}`.toLowerCase().includes(search.toLowerCase())
  ), [games, competition, country, region, regionOf, status, search]);

  const featured = filtered.find(g => g.status === "LIVE") ?? filtered[0];
  // The demonstration set is "today's" fixtures; another matchday is honestly empty.
  const matchday = filtered.filter(g => source === "demo" ? day === todayKey : g.dateKey === day).slice(0, 3);
  const activeDay = days.find(d => d.key === day) ?? days[4];

  return <div className="sh-page">
    <div className="sh-heading"><div><div className="sh-eyebrow">Global basketball</div><h1 className="sh-title">Basketball Center</h1><div className="sh-subtitle">Follow leagues and competitions around the world — from the NBA and EuroLeague to African, Asian and national-team basketball.</div></div><div className="sh-heading-meta"><CenterBadge sport="Basketball"/><div className="sh-updated">Updated: {lastUpdated}</div></div></div>

    <div className="sh-dash">
      <LeagueRail
        continents={["Africa", "Asia", "Europe", "North America", "South America", "Oceania", "International"]}
        activeContinent={region}
        onSelectContinent={setRegion}
        competitions={competitions}
        activeCompetition={competition}
        onSelectCompetition={setCompetition}
        countries={countries}
        activeCountry={country}
        onSelectCountry={setCountry}
      />

      <div className="sh-dash-main">
        <Spotlight game={featured} source={source} quarterMinutes={featured?.competitionId === "nba" && source !== "demo" ? 12 : 10}/>
        <LiveScorePanel season={seasonLabel()} icon="🏀">
          <DayStrip days={days} activeKey={day} onSelect={key => { setDay(key); onSelectDay?.(key); }}/>
          {matchday.length
            ? <div className="sh-scards">{matchday.map(g => <ScoreCard key={g.id} game={g}/>)}</div>
            : <div className="sh-empty">{source === "loading" ? "Loading fixtures…" : source === "error" ? "Fixtures are unavailable for this date. Choose another date or try again shortly." : <>No {source === "demo" ? "demonstration " : ""}fixtures on {activeDay.label}.</>}</div>}
        </LiveScorePanel>
      </div>

      <div className="sh-players-col">
        <PlayerDetails players={leaders} unit={unitFor} profileBase="/basketball"/>
      </div>
    </div>

    <section className="sh-board" aria-labelledby="sh-board-title">
      <div className="sh-section-head">
        <h2 className="sh-section-title" id="sh-board-title">Match board</h2>
        <span className="sh-section-note">{filtered.length} of {games.length} matches</span>
      </div>
      <FilterBar competitions={competitions} countries={countries} competition={competition} setCompetition={setCompetition} country={country} setCountry={setCountry} status={status} setStatus={setStatus} search={search} setSearch={setSearch}
        extra={<select className="sh-select" value={region} onChange={e=>setRegion(e.target.value)} aria-label="Filter region"><option>All regions</option>{(regions ?? ["Africa","Asia","Europe","North America","South America","Oceania","International"]).map(r=><option key={r}>{r}</option>)}</select>}
      />
      <div className="sh-grid">
        <div className="sh-main-col">
          <GamesPanel source={source} games={filtered} title="Basketball scores & fixtures"/>
          <StandingsTable groups={standings}/>
        </div>
        <aside className="sh-side-col">
          <StatsGrid stats={stats}/>
          <Leaders leaders={leaders} title="Player statistics leaders"/>
          <Panel title="Competition coverage" note="Browse regions"><div className="sh-leaders">{["Africa · BAL, WBL Africa","Europe · EuroLeague, EuroCup, BCL","North America · NBA, WNBA, G League","Asia · CBA, B.LEAGUE, PBA","Oceania · NBL Australia"].map(x=><div className="sh-leader" key={x}><span className="sh-dot"/><div className="sh-leader-info"><div className="sh-leader-name">{x}</div><div className="sh-leader-meta">Competition directory category</div></div></div>)}</div></Panel>
        </aside>
      </div>
    </section>
  </div>;
}
