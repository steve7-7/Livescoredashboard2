import { MaybeLink } from "./components/ui";
import { SportImage, leagueCrest, CONTINENT_BADGES } from "./components/SportImages";
import { FeaturedArtwork } from "./components/FeaturedArtwork";
import { FeaturedVideo } from "./components/FeaturedVideo";
import { slugify } from "./utils/entities";
import React, { useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Clock, MapPin } from "lucide-react";

/**
 * The shared pieces of the two sport centres.
 *
 * These arrived as a standalone page set that drew its own top bar — a second
 * ScoreHub wordmark, a second "LIVE SPORTS" line — directly under the app's
 * real header. Inside ScoreHub that is one logo too many. `BrandHeader` is
 * gone: the layout supplies the header, and each page states its own identity
 * in a `CenterBadge` beside the H1.
 *
 * The dashboard pieces below (`LeagueRail`, `Spotlight`, `DayStrip`,
 * `ScoreCard`, `PlayerDetails`) follow the reference layout: a league rail on
 * the left, a live spotlight and score strip in the middle, player cards on
 * the right. The board pieces under them (`FilterBar`, `GamesPanel`,
 * `StandingsTable`, `StatsGrid`, `Leaders`) are unchanged in structure.
 */

/** The page's own identity: which centre you are looking at. */
export function CenterBadge({ sport }) {
  return (
    <span className="sh-center-badge">
      <i className="sh-dot" aria-hidden="true" />
      {sport.toUpperCase()} CENTER
    </span>
  );
}

/** "Basketball Champions League" → BCL, "EuroLeague" → EUR, "NBA" → NBA. */
export function crestCode(name = "") {
  const acronym = /\b[A-Z]{2,4}\b/.exec(name);
  if (acronym) return acronym[0];
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.map((word) => word[0]).join("").slice(0, 3).toUpperCase();
  return name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "•••";
}

const COUNTRY_FLAGS = {
  "United States": "🇺🇸",
  Spain: "🇪🇸",
  Germany: "🇩🇪",
  Europe: "🇪🇺",
  Africa: "🌍",
  Australia: "🇦🇺",
  China: "🇨🇳",
  Philippines: "🇵🇭",
  Kenya: "🇰🇪",
  "International games": "🌍",
};

/** How far through the match we are, from the clock the data carries. */
export function gameProgress(game, quarterMinutes = 12) {
  if (!game) return 0;
  if (game.status === "FINAL") return 100;
  if (game.status !== "LIVE") return 0;
  const quarter = /Q(\d)/.exec(game.clock) || /(\d)(?:st|nd|rd|th)/.exec(game.clock);
  const remaining = /(\d{1,2}):(\d{2})/.exec(game.clock);
  if (!quarter) return remaining ? 50 : 0;
  const left = remaining ? Number(remaining[1]) * 60 + Number(remaining[2]) : quarterMinutes * 30;
  const within = Math.max(0, Math.min(1, 1 - left / (quarterMinutes * 60)));
  const period = Math.min(4, Math.max(1, Number(quarter[1])));
  return Math.round(((period - 1 + within) / 4) * 100);
}

/** The season a competition is in, worked out from the calendar. */
export function seasonLabel(now = new Date()) {
  const year = now.getFullYear();
  return now.getMonth() >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function LeagueRail({
  competitions,
  activeCompetition,
  onSelectCompetition,
  countries,
  activeCountry,
  onSelectCountry,
  continents, activeContinent, onSelectContinent,
}) {
  const [leaguesOpen, setLeaguesOpen] = useState(true);
  const [countriesOpen, setCountriesOpen] = useState(true);

  return (
    <aside className="sh-rail" aria-label="Filter by league or country">
      {continents && <nav className="sh-continent-filters" aria-label="Filter by continent">
        <div className="sh-rail-title">Continents</div>
        {["All regions", ...continents].map(name => <button key={name} type="button" className="sh-rail-row" aria-pressed={activeContinent === name} onClick={()=>onSelectContinent(name)}><span className="sh-continent-crest" aria-hidden="true">{CONTINENT_BADGES[name] ?? "🌐"}</span><span className="sh-rail-label">{name === "All regions" ? "All continents" : name}</span></button>)}
      </nav>}

      <div className="sh-rail-head">
        <span className="sh-rail-title">Popular Leagues</span>
        <button
          type="button"
          className="sh-rail-toggle"
          onClick={() => setLeaguesOpen((open) => !open)}
          aria-expanded={leaguesOpen}
          aria-label={leaguesOpen ? "Collapse popular leagues" : "Expand popular leagues"}
        >
          {leaguesOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>
      {leaguesOpen ? (
        <ul className="sh-rail-list">
          {competitions.map((competition) => {
            const active = activeCompetition === competition.id;
            return (
              <li key={competition.id}>
                <button
                  type="button"
                  className={`sh-rail-row ${active ? "is-active" : ""}`}
                  aria-pressed={active}
                  aria-label={competition.name}
                  title={active ? `Clear the ${competition.name} filter` : `Show only ${competition.name}`}
                  onClick={() => onSelectCompetition(active ? "all" : competition.id)}
                >
                  <SportImage className="sh-rail-mark" src={competition.logo ?? leagueCrest(competition.id)} fallback={crestCode(competition.name)} label={`${competition.name} crest`}/>
                  <span className="sh-rail-label">{competition.name}</span>
                  <ChevronDown className="sh-rail-chev" size={13} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="sh-rail-section">
        <span>International</span>
        <button
          type="button"
          className="sh-rail-toggle"
          onClick={() => setCountriesOpen((open) => !open)}
          aria-expanded={countriesOpen}
          aria-label={countriesOpen ? "Collapse countries" : "Expand countries"}
        >
          {countriesOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>
      {countriesOpen ? (
        <ul className="sh-rail-list">
          {countries.filter((country) => country !== "All countries").map((country) => {
            const active = activeCountry === country;
            const flag = COUNTRY_FLAGS[country];
            return (
              <li key={country}>
                <button
                  type="button"
                  className={`sh-rail-row ${active ? "is-active" : ""}`}
                  aria-pressed={active}
                  title={active ? "Clear the country filter" : `Show only ${country}`}
                  onClick={() => onSelectCountry(active ? "All countries" : country)}
                >
                  <span className={`sh-rail-mark ${flag ? "is-flag" : ""}`} aria-hidden="true">
                    {flag ?? country.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="sh-rail-label">{country}</span>
                  <ChevronDown className="sh-rail-chev" size={13} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </aside>
  );
}

/** The featured match: the live one if there is one, otherwise the first. */
export function Spotlight({ game, quarterMinutes = 12, source = "demo", sport = "basketball" }) {
  if (!game) {
    return (
      <section className="sh-spot" aria-label="Featured match">
        <div className="sh-spot-art" aria-hidden="true"><span>—</span><span>—</span></div>
        <div className="sh-spot-foot">
          <div className="sh-empty">{source === "demo" ? "No demonstration match to feature for this selection." : source === "loading" ? "Loading featured match…" : source === "error" ? "Featured match unavailable." : "No match to feature for this selection."}</div>
        </div>
      </section>
    );
  }
  const live = game.status === "LIVE";
  const final = game.status === "FINAL";
  const progress = gameProgress(game, quarterMinutes);

  return (
    <section className="sh-spot" aria-label={`Featured match: ${game.home} v ${game.away}`}>
      <FeaturedVideo key={`${sport}:${game.id}:${game.kickoffAt ?? ""}`} game={game} sport={sport}/>
      {game.detailHref && <MaybeLink to={game.detailHref} className="sh-spot-detail">Match details ↗</MaybeLink>}
      <FeaturedArtwork game={game} sport={sport}/>
      <div className="sh-spot-art" aria-hidden="true">
        <SportImage src={game.homeLogo} fallback={game.homeCode} className="sh-spot-team-art"/>
        <SportImage src={game.awayLogo} fallback={game.awayCode} className="sh-spot-team-art"/>
      </div>
      <span className={`sh-spot-live ${live ? "" : "is-upcoming"}`}>
        <i className="sh-dot" aria-hidden="true" />
        {live ? "Live" : final ? "Full time" : "Upcoming"}
      </span>
      <div className="sh-spot-body">
        <div className="sh-spot-side">
          <SportImage src={game.homeLogo} fallback={game.homeCode} className="sh-crest is-lg"/>
          <span className="sh-spot-team">{game.home}</span>
        </div>
        <div className="sh-spot-score">
          <strong className="sh-score">{game.homeScore ?? "–"}</strong>
          <span>:</span>
          <strong className="sh-score">{game.awayScore ?? "–"}</strong>
        </div>
        <div className="sh-spot-side is-away">
          <SportImage src={game.awayLogo} fallback={game.awayCode} className="sh-crest is-lg"/>
          <span className="sh-spot-team">{game.away}</span>
        </div>
      </div>
      <div className="sh-spot-foot">
        <div
          className="sh-spot-track"
          role="img"
          aria-label={`Match progress, ${progress} per cent`}
        >
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="sh-spot-status">
          <span className="sh-spot-meta">
            <span className="sh-spot-chip">
              <Clock size={11} aria-hidden="true" />
              {game.clock}
            </span>
            <span>
              <MapPin size={11} aria-hidden="true" />
              {game.venue}
            </span>
          </span>
          <span className={`sh-spot-chip ${live ? "is-live" : ""}`}>{game.competition}</span>
        </div>
      </div>
    </section>
  );
}

export function DayStrip({ days, activeKey, onSelect }) {
  return (
    <div className="sh-days" role="group" aria-label="Matchday">
      {days.map((day) => {
        const active = day.key === activeKey;
        return (
          <button
            key={day.key}
            type="button"
            className={`sh-day ${active ? "is-active" : ""}`}
            aria-pressed={active}
            aria-label={day.label}
            onClick={() => onSelect(day.key)}
          >
            <span className="sh-day-num">{day.day}</span>
            <span className="sh-day-name">{day.weekday}</span>
          </button>
        );
      })}
    </div>
  );
}

function statusChip(game) {
  if (game.status === "FINAL") return "Final";
  if (game.status === "LIVE") return game.clock;
  return game.clock.includes("·") ? game.clock.split("·").pop().trim() : game.clock;
}

export function ScoreCard({ game }) {
  const live = game.status === "LIVE";
  const final = game.status === "FINAL";
  const scored = game.homeScore != null && game.awayScore != null;
  const homeLeading = scored && game.homeScore > game.awayScore;
  const awayLeading = scored && game.awayScore > game.homeScore;

  return (
    <article className="sh-scard" data-crest={game.homeCode}>
      {game.detailHref && <MaybeLink to={game.detailHref} className="sh-scard-detail" aria-label={`Match details: ${game.home} v ${game.away}`}><span className="sh-sr-only">Match details</span></MaybeLink>}
      <div className="sh-scard-head">
        <div className="sh-vs">
          <span className="sh-crest" aria-hidden="true">{game.homeCode}</span>
          <span className="sh-vs-label">V/S</span>
          <span className="sh-crest" aria-hidden="true">{game.awayCode}</span>
        </div>
        <span className="sh-icon-btn" aria-hidden="true"><Clock size={11} /></span>
      </div>
      <div className="sh-scard-meta">
        <span className="sh-chip-league">
          <i className="sh-dot" aria-hidden="true" />
          {game.competition}
        </span>
        <span className={`sh-chip-status ${live ? "is-live" : final ? "is-final" : ""}`}>
          {statusChip(game)}
        </span>
      </div>
      <div className="sh-srows">
        <div className={`sh-srow ${homeLeading ? "is-leading" : ""}`}>
          <span>{game.home}</span>
          <strong className="sh-score">{game.homeScore ?? "–"}</strong>
        </div>
        <div className={`sh-srow ${awayLeading ? "is-leading" : ""}`}>
          <span>{game.away}</span>
          <strong className="sh-score">{game.awayScore ?? "–"}</strong>
        </div>
      </div>
      <div className="sh-scard-foot">
        <span><MapPin size={10} aria-hidden="true" />{game.venue}</span>
        <span className="sh-ref">#{String(game.id).padStart(3, "0")}</span>
      </div>
    </article>
  );
}

export function LiveScorePanel({ season, icon = "🏀", children }) {
  return (
    <section className="sh-panel">
      <div className="sh-panel-head">
        <div className="sh-panel-title">
          <span className="sh-sport-icon" aria-hidden="true">{icon}</span>
          Live Score
        </div>
        <span className="sh-season">
          <CalendarDays size={11} aria-hidden="true" />
          {season}
          <ChevronDown size={11} aria-hidden="true" />
        </span>
      </div>
      {children}
    </section>
  );
}

function shortTeam(team = "") {
  const words = team.split(/\s+/);
  return words.length > 1 ? words[words.length - 1] : team;
}

export function PlayerDetails({ players, unit, title = "Player Details", limit = 3, profileBase }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? players : players.slice(0, limit);

  return (
    <section className="sh-panel" aria-label={title}>
      <div className="sh-panel-head">
        <div className="sh-panel-title">{title}</div>
        <button
          type="button"
          className="sh-viewall"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Show less" : "View all"}
        </button>
      </div>
      {profileBase && <a className="sh-viewall" href={`${profileBase}/top-scorers`}>Open full leaderboard ↗</a>}
      <div className="sh-pcards">
        {shown.map((player, index) => {
          const rank = String(index + 1).padStart(2, "0");
          return (
            <article className="sh-pcard" key={player.name}>
              <span className="sh-pcard-rank" aria-hidden="true">{rank}</span>
              <span className="sh-pcard-rating">
                <b>{player.value}</b>
                <i>{unit(player)}</i>
              </span>
              <div className="sh-pcard-body">
                <div className="sh-pcard-id">
                  <p className="sh-pcard-name">{profileBase ? <a href={`${profileBase}/player/${slugify(player.name)}`} aria-label={`Player profile: ${player.name}`}>{player.name}</a> : player.name}</p>
                  <p className="sh-pcard-meta">{player.metric}</p>
                </div>
                <SportImage className="sh-pcard-avatar" src={player.headshot} fallback={player.initials} label={`${player.name} portrait`}/>
              </div>
              <dl className="sh-pcard-stats">
                <div><dt>Rank</dt><dd>{rank}</dd></div>
                <div><dt>{player.valueLabel ?? "Avg"}</dt><dd>{player.value}</dd></div>
                <div><dt>Unit</dt><dd>{unit(player)}</dd></div>
                <div><dt>Team</dt><dd>{shortTeam(player.team)}</dd></div>
              </dl>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function GameCard({ game }) {
  const live = game.status === "LIVE";
  return (
    <article className="sh-game">
      {game.detailHref && <MaybeLink to={game.detailHref} className="sh-scard-detail" aria-label={`Match details: ${game.home} v ${game.away}`}><span className="sh-sr-only">Match details</span></MaybeLink>}
      <div className="sh-game-top">
        <span>{game.competition}</span>
        <span className={`sh-status ${live ? "live" : ""}`}>
          {game.status === "UPCOMING" ? "UPCOMING" : game.status}
        </span>
      </div>
      <div className="sh-team-row">
        <div className="sh-team-name">
          <span className="sh-crest" aria-hidden="true">{game.homeCode}</span>
          <span>{game.home}</span>
        </div>
        <strong className="sh-score">{game.homeScore ?? "—"}</strong>
      </div>
      <div className="sh-team-row">
        <div className="sh-team-name">
          <span className="sh-crest" aria-hidden="true">{game.awayCode}</span>
          <span>{game.away}</span>
        </div>
        <strong className="sh-score">{game.awayScore ?? "—"}</strong>
      </div>
      <div className="sh-game-foot">
        <span>{game.venue}</span>
        <strong>{game.clock}</strong>
      </div>
    </article>
  );
}

export function Panel({ title, note, children }) {
  return (
    <section className="sh-panel">
      <div className="sh-panel-head">
        <div className="sh-panel-title">{title}</div>
        {note && <div className="sh-panel-note">{note}</div>}
      </div>
      {children}
    </section>
  );
}

export function StatsGrid({ stats }) {
  return (
    <Panel title="Competition snapshot" note="Overview">
      <div className="sh-stats">
        {stats.map((s) => (
          <div className="sh-stat" key={s.label}>
            <div className="sh-stat-label">{s.label}</div>
            <div className="sh-stat-value">{s.value}</div>
            <div className="sh-stat-foot">{s.foot}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function Leaders({ leaders, title = "Player leaders" }) {
  return (
    <Panel title={title} note="Season leaders">
      <div className="sh-leaders">
        {leaders.map((p, i) => (
          <div className="sh-leader" key={p.name}>
            <div className="sh-leader-rank">{String(i + 1).padStart(2, "0")}</div>
            <div className="sh-avatar" aria-hidden="true">{p.initials}</div>
            <div className="sh-leader-info">
              <div className="sh-leader-name">{p.name}</div>
              <div className="sh-leader-meta">{p.team} · {p.metric}</div>
            </div>
            <div className="sh-leader-value">
              {p.value}
              <small>{p.metric}</small>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function StandingsTable({ groups, nfl = false }) {
  return (
    <Panel title={nfl ? "Conference & division standings" : "League standings"} note="Sample table">
      {groups.map((group) => (
        <div key={group.group}>
          <div className="sh-group-title">{group.group}</div>
          <div className="sh-table-wrap">
            <table className="sh-table">
              <thead>
                <tr>
                  <th>TEAM</th>
                  <th>GP</th>
                  <th>W</th>
                  <th>L</th>
                  {nfl ? <th>T</th> : null}
                  <th>PCT</th>
                  {nfl ? <><th>PF</th><th>PA</th></> : <><th>GB</th><th>STRK</th></>}
                </tr>
              </thead>
              <tbody>
                {group.rows.map((r, i) => (
                  <tr key={r.code}>
                    <td>
                      <span className="sh-team-cell">
                        <span className="sh-rank">{i + 1}</span>
                        <span className="sh-mini-crest" aria-hidden="true">{r.code}</span>
                        {r.team}
                      </span>
                    </td>
                    <td>{r.p}</td>
                    <td className="sh-positive">{r.w}</td>
                    <td>{r.l}</td>
                    {nfl ? <td>{r.t}</td> : null}
                    <td>{r.pct}</td>
                    {nfl ? <><td>{r.pf}</td><td>{r.pa}</td></> : <><td>{r.gb}</td><td>{r.streak}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </Panel>
  );
}

export function FilterBar({ competitions, countries, competition, setCompetition, country, setCountry, status, setStatus, search, setSearch, extra }) {
  return (
    <div className="sh-filters">
      <select className="sh-select" value={competition} onChange={(e) => setCompetition(e.target.value)} aria-label="Filter competition">
        <option value="all">All competitions</option>
        {competitions.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}
      </select>
      <select className="sh-select" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Filter country">
        <option value="All countries">All countries</option>
        {countries.filter((c) => c !== "All countries").map((c) => <option key={c}>{c}</option>)}
      </select>
      {extra}
      <input
        className="sh-search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search teams or competitions..."
        aria-label="Search teams or competitions"
      />
      <div className="sh-tabs">
        {["ALL", "LIVE", "UPCOMING", "FINAL"].map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`sh-tab ${status === s ? "active" : ""}`}>
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

export function GamesPanel({ games, source = "demo", title = "Scores & fixtures" }) {
  return (
    <Panel title={title} note={`${games.length} matches`}>
      {games.length
        ? <div className="sh-games">{games.map((g) => <GameCard key={g.id} game={g} />)}</div>
        : <div className="sh-empty">No matches match these filters.</div>}
      <div className="sh-footnote">
        {source === "demo" ? "Scores shown are demonstration data. Connect a verified sports data feed for live updates." : source === "loading" ? "Loading scores from the feed…" : source === "error" ? "Scores unavailable for this date. No demonstration values are shown as live." : "Scores supplied by ESPN. Automatically refreshed every 60 seconds."}
      </div>
    </Panel>
  );
}
