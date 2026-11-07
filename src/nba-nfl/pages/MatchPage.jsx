import { SITE_URL } from "../../utils/siteUrl";
import { buildMatchSeo } from "../seo/matchSeo";
import { installMatchSeo } from "../seo/installMatchSeo";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { MatchInsights } from "../components/MatchInsights";
import "../match-h2h.css";
import { detailSport } from "../data/detailConfig";
import { demoCommentary } from "../data/commentaryData";
import {
  ESPN_LEAGUES,
  isEspnDisabled,
  leagueKeyForCompetition,
  loadMatchSummary,
} from "../services/espn";
import { gameClockLabel } from "../utils/dates";
import { EmptyState, Panel, PanelHead, TeamLogo } from "../components/ui";
import { IconClock, IconPlay } from "../components/Icons";

function findDemoGame(games, matchId) {
  return games.find((game) => String(game.id) === String(matchId)) ?? null;
}

const STATUS_KIND = { LIVE: "is-live", FINAL: "is-final", UPCOMING: "is-soon" };

export default function MatchPage({ sport = "basketball" }) {
  const config = detailSport(sport);
  const { matchId: currentId, eventId, league: routedLeague } = useParams();
  const matchId = currentId ?? eventId;
  const [params] = useSearchParams();
  const returnPath = params.get("from") === "center" ? sport === "football" ? "/nfl-center" : "/basketball-center" : config.hub;
  const returnLabel = params.get("from") === "center" ? sport === "football" ? "NFL Center" : "Basketball Center" : config.hubLabel;
  const demoGame = findDemoGame(config.games, matchId);

  // The card that links here carries its competition, so a college or EuroLeague
  // fixture asks the right ESPN board instead of the flagship one.
  const competitionId = demoGame?.competitionId ?? params.get("competition");
  const leagueKey = routedLeague ?? leagueKeyForCompetition(competitionId) ?? config.leagueKey;
  const competitionName =
    demoGame?.competition ?? ESPN_LEAGUES[leagueKey]?.competition ?? config.label;

  const [error,setError] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(!isEspnDisabled());

  useEffect(() => {
    setSummary(null); setError(false);
    if (isEspnDisabled()) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    loadMatchSummary(leagueKey, matchId, {force:attempt>0})
      .then((payload) => {
        // A game with a scoreline but no plays yet still has a page.
        if (active && (payload.teams.length || payload.plays.length)) setSummary(payload);
      })
      .catch(() => {if(active)setError(true);})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [leagueKey, matchId, attempt]);

  const summaryHome =
    summary?.teams?.find((team) => team.homeAway === "home") ?? summary?.teams?.[0] ?? null;
  const summaryAway =
    summary?.teams?.find((team) => team.homeAway === "away") ?? summary?.teams?.[1] ?? null;

  const teams = {
    home: !summary && demoGame
      ? {
          name: demoGame.home,
          code: demoGame.homeCode,
          logo: demoGame.homeLogo,
          score: demoGame.homeScore,
        }
      : summaryHome,
    away: !summary && demoGame
      ? {
          name: demoGame.away,
          code: demoGame.awayCode,
          logo: demoGame.awayLogo,
          score: demoGame.awayScore,
        }
      : summaryAway,
  };

  const stale=summary?.cacheInfo?.state==='stale';
  const state = stale?'CACHED':(!summary ? demoGame?.status : null) ?? (summary?.state === "in" ? "LIVE" : summary?.state === "post" ? "FINAL" : "UPCOMING");

  const statusText = stale?'Cached match state — current status unavailable':!summary && demoGame
    ? demoGame.status === "FINAL"
      ? "Final"
      : demoGame.clock || gameClockLabel(demoGame)
    : summary?.statusText ?? (state === "UPCOMING" ? "Scheduled" : null);

  const plays = useMemo(
    () => (summary ? summary.plays : demoGame ? demoCommentary[String(matchId)]?.plays ?? [] : []),
    [summary, matchId]
  );

  const scope = sport === "football" ? "nfl" : "basketball";
  const centerPath = scope === "nfl" ? "/nfl-center" : "/basketball-center";
  const centerLabel = scope === "nfl" ? "NFL Center" : "Basketball Center";
  const seoHome = summary?.teams?.find(team=>team.homeAway==="home")?.name;
  const seoAway = summary?.teams?.find(team=>team.homeAway==="away")?.name;
  const matchSeo=useMemo(()=>buildMatchSeo({
    origin:SITE_URL,scope,league:leagueKey,eventId:String(matchId??""),home:seoHome,away:seoAway,facts:summary?.seoFacts,stale,cachedAt:summary?.cacheInfo?.fetchedAt,
    verified:!!summary&&!error&&summary.teams?.length===2&&String(summary.eventId)===String(matchId),
  }),[scope,leagueKey,matchId,seoHome,seoAway,summary?.eventId,summary?.seoFacts,summary?.teams?.length,stale,summary?.cacheInfo?.fetchedAt,error]);
  useEffect(()=>installMatchSeo(matchSeo),[matchSeo]);

  const breadcrumb = <nav className="sh-crumbs" aria-label="Breadcrumb">
    <Link to="/">Home</Link><span aria-hidden="true">/</span>
    <Link to={centerPath}>{centerLabel}</Link><span aria-hidden="true">/</span>
    <span aria-current="page">{seoHome && seoAway ? `${seoHome} vs ${seoAway}` : "Match details"}</span>
  </nav>;

  const backLink = (
    <Link className="sh-detail-back" to={returnPath}>
      Back to {returnLabel}
    </Link>
  );

  if (!demoGame && !summary) {
    if (loading) {
      return (
        <div className="sh-detail sh-h2h">
          {breadcrumb}
          <Panel className="sh-detail-panel">
            <PanelHead icon={<IconPlay size={15} />} title="Commentary" note="ESPN play-by-play" />
            <p className="sh-detail-note" role="status">
              Loading the play-by-play from ESPN…
            </p>
          </Panel>
          {backLink}
        </div>
      );
    }

    return (
      <div className="sh-detail sh-h2h">
        {breadcrumb}
        <EmptyState
          title={error ? "ESPN match details are unavailable" : "We couldn't find that match"}
          hint="Open a game from the live score rail so its commentary can load."
        />
        {error && <button className="sh-tab" onClick={()=>setAttempt(n=>n+1)}>Try again</button>}
        {backLink}
      </div>
    );
  }

  return (
    <div className="sh-detail sh-h2h">
      {breadcrumb}

      <div className="sh-h2h-heading"><h1 className="sh-h2h-title">{competitionName} <span>| Head-to-head</span></h1><span className="sh-h2h-badge">{summary ? stale ? "CACHED MATCH DATA" : state === "LIVE" ? "LIVE MATCH DATA" : state === "FINAL" ? "FINAL MATCH DATA" : "PRE-MATCH DATA" : "DEMONSTRATION DATA"}</span></div>
      {error && <p role="status">ESPN unavailable. <button className="sh-tab" onClick={()=>setAttempt(n=>n+1)}>Try again</button></p>}
      {!summary && demoGame && <p role="status">Demonstration match and sample play-by-play — not a live result.</p>}
      {!stale&&summary?.cacheInfo?.fetchedAt&&<p className="sh-subtitle">ESPN data · Last verified <time dateTime={summary.cacheInfo.fetchedAt}>{summary.cacheInfo.fetchedAt}</time></p>}
      {stale&&<p role="status">Cached ESPN snapshot · Last verified <time dateTime={summary.cacheInfo.fetchedAt}>{summary.cacheInfo.fetchedAt}</time>. Current match status is unavailable; these are not live updates. <button className="sh-tab" onClick={()=>setAttempt(n=>n+1)}>Refresh match data</button></p>}
      {(matchSeo.indexable||stale) && <p className="sh-subtitle">{matchSeo.description}</p>}
      <header className="sh-detail-hero sh-match-hero">
        <div className="sh-match-team">
          <TeamLogo src={teams.home?.logo} code={teams.home?.code} size="lg" />
          <div>
            <b>{teams.home?.name ?? "TBD"}</b>
            <i>Home</i>
          </div>
          <span className="sh-match-score">{teams.home?.score ?? "—"}</span>
        </div>

        <div className="sh-match-mid">
          <span className={`sh-detail-chip ${STATUS_KIND[state] ?? "is-soon"}`}>
            {statusText ?? "Scheduled"}
          </span>
          <span className="sh-match-venue">{summary?.venue ?? demoGame?.venue ?? ""}</span>
        </div>

        <div className="sh-match-team is-away">
          <span className="sh-match-score">{teams.away?.score ?? "—"}</span>
          <div>
            <b>{teams.away?.name ?? "TBD"}</b>
            <i>Away</i>
          </div>
          <TeamLogo src={teams.away?.logo} code={teams.away?.code} size="lg" />
        </div>
      </header>

      <MatchInsights summary={summary} teams={teams}/>

      <Panel className="sh-detail-panel">
        <PanelHead
          icon={<IconPlay size={15} />}
          title="Commentary"
          note={
            plays.length
              ? summary?.plays?.length
                ? "ESPN play-by-play"
                : "Sample play-by-play"
              : undefined
          }
        />

        {plays.length ? (
          <ol className="sh-commentary">
            {plays.map((play, index) => (
              <li key={`${play.clock}-${index}`}>
                <span className="sh-commentary-clock">
                  <IconClock size={12} />
                  {play.clock}
                </span>
                <span className="sh-commentary-text">
                  {play.team ? <b>{play.team}</b> : null}
                  {play.text}
                </span>
                {play.score ? <span className="sh-commentary-score">{play.score}</span> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="sh-detail-note">
            {state === "UPCOMING"
              ? `Commentary starts at ${statusText ?? "tip-off"} — come back when the game is live.`
              : loading
                ? "Loading the play-by-play from ESPN…"
                : "ESPN has not published play-by-play for this game yet."}
          </p>
        )}
      </Panel>

      {backLink}
    </div>
  );
}
