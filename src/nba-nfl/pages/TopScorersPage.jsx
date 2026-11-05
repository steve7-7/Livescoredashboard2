import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { detailSport } from "../data/detailConfig";
import { basketballScorers, nflScorers, portraitFor } from "../data/scorersData";
import { isEspnDisabled, loadLeaderboard } from "../services/espn";
import { buildPlayerIndex, findPlayer, slugify, rememberPlayers } from "../utils/entities";
import { Panel, PanelHead } from "../components/ui";
import { IconChart } from "../components/Icons";

/**
 * Portrait ladder: ESPN headshot -> bundled artwork -> initials.
 * A broken or missing image never leaves a hole in the row.
 */
function ScorerAvatar({ sport, name, photo, initials }) {
  const fallback = useMemo(() => portraitFor(sport, name), [sport, name]);
  const [source, setSource] = useState(photo ?? fallback);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setSource(photo ?? fallback);
    setBroken(false);
  }, [photo, fallback]);

  const handleError = () => {
    if (source !== fallback && fallback) {
      setSource(fallback);
      return;
    }
    setBroken(true);
  };

  if (broken || !source) {
    return (
      <span className="sh-scorer-avatar is-mono" aria-hidden="true">
        {initials ?? name.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <span className="sh-scorer-avatar">
      <img src={source} alt="" loading="lazy" decoding="async" onError={handleError} />
    </span>
  );
}

export default function TopScorersPage({ sport = "basketball" }) {
  const config = detailSport(sport);
  const demo = sport === "football" ? nflScorers : basketballScorers;
  const [boards, setBoards] = useState(demo);
  const [source,setSource] = useState("demo");
  const [attempt,setAttempt] = useState(0);

  const players = useMemo(() => buildPlayerIndex(config.players ?? config.leaders), [config]);

  useEffect(() => {
    setBoards(demo);
    if (isEspnDisabled()) return undefined;
    let active = true;
    loadLeaderboard(config.leagueKey, {force:attempt>0})
      .then((remote) => {
        if (active) {
          setBoards(remote); setSource("espn");
          rememberPlayers(sport, remote.flatMap(board=>board.entries.map(entry=>({...entry,league:config.leagueKey,metric:board.metric,valueLabel:sport==="football"?"Total":"Avg"}))));
        }
      })
      .catch(() => { if(active){setSource("offline");setBoards(demo);} });
    return () => {
      active = false;
    };
  }, [config.leagueKey, demo, attempt]);

  return (
    <div className="sh-detail">
      <header className="sh-page-head">
        <span className="sh-detail-kicker">{config.hubLabel} leaderboards</span>
        <h1 className="sh-detail-title">Top scorers</h1>
        <p className="sh-page-sub">
          {source === "espn" ? `Leaders returned by the ${config.label} feed.` : "Demonstration leaderboard — not current live statistics."}
        </p>
      </header>

      {source === "offline" && <div role="status">ESPN unavailable. <button className="sh-tab" onClick={()=>setAttempt(n=>n+1)}>Try again</button></div>}
      {source === "espn" && !boards.length && <p>No leaders are published yet.</p>}
      <div className="sh-scorers-grid">
        {boards.map((board) => (
          <Panel className="sh-detail-panel" key={board.metric}>
            <PanelHead
              icon={<IconChart size={15} />}
              title={board.metric}
              note={source !== "espn" ? "DEMONSTRATION DATA" : board.short ? `${board.short} · top ${board.entries.length}` : undefined}
            />
            <ol className="sh-scorer-list">
              {board.entries.map((entry, index) => {
                const profile = slugify(entry.name);
                const row = (
                  <>
                    <span className="sh-scorer-rank">{index + 1}</span>
                    <ScorerAvatar
                      sport={sport}
                      name={entry.name}
                      photo={entry.headshot}
                      initials={entry.initials}
                    />
                    <span className="sh-scorer-name">
                      <b>{entry.name}</b>
                      <i>{entry.team}</i>
                    </span>
                    <span className="sh-scorer-value">{entry.value}</span>
                  </>
                );
                return (
                  <li key={`${entry.name}-${index}`}>
                    {profile ? (
                      <Link className="sh-scorer-row" to={`${config.hub}/player/${profile}`}>
                        {row}
                      </Link>
                    ) : (
                      <div className="sh-scorer-row">{row}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </Panel>
        ))}
      </div>

      <p className="sh-detail-note">
        Portraits use ESPN headshots when available; initials otherwise. Demonstration boards are explicitly labelled and are never merged into ESPN boards.
      </p>
    </div>
  );
}
