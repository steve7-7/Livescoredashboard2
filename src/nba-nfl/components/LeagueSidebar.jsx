import React, { useId, useState } from "react";
import { IconChevronDown } from "./Icons";
import { SportImage, leagueCrest, CONTINENT_BADGES } from "./SportImages";
import { Flag } from "./ui";

export const FLAG_CODES = {
  "United States": "us",
  Argentina: "ar",
  Australia: "au",
  China: "cn",
  Egypt: "eg",
  France: "fr",
  Germany: "de",
  Greece: "gr",
  Italy: "it",
  Japan: "jp",
  Kenya: "ke",
  Nigeria: "ng",
  Philippines: "ph",
  Senegal: "sn",
  Serbia: "rs",
  "South Korea": "kr",
  Spain: "es",
  "United Kingdom": "gb",
  Europe: "eu",
  Africa: null,
};

function SideHead({ children, count, collapsible, expanded, onToggle }) {
  return (
    <div className="sh-side-head">
      <span>{children}</span>
      <span className="sh-side-head-meta">
        {typeof count === "number" ? <span className="sh-side-count">{count}</span> : null}
        {collapsible ? (
          <button
            type="button"
            className="sh-side-toggle"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${children}`}
            title={expanded ? "Collapse" : "Show all"}
          >
            <IconChevronDown size={15} className={expanded ? "is-up" : ""} />
          </button>
        ) : (
          <IconChevronDown size={15} className="is-up" />
        )}
      </span>
    </div>
  );
}

function SideRow({ badge, badgeColor, label, tag, meta, active, onClick, ariaLabel, title, flagCode, logo, continent }) {
  return (
    <button
      type="button"
      className={`sh-league ${badge ? "" : "sh-league-plain"} ${active ? "is-active" : ""}`}
      onClick={onClick}
      aria-pressed={active}
      aria-label={ariaLabel}
      title={title ?? label}
    >
      {logo || continent ? <SportImage className="sh-league-badge" src={logo} fallback={continent ? CONTINENT_BADGES[label] : badge} label={logo ? `${label} crest` : ""}/> : badge ? (
        <span
          aria-hidden="true"
          className="sh-league-badge sh-league-badge-sm"
          style={{ background: "var(--color-accent)" }}
        >
          {badge}
        </span>
      ) : (
        <Flag code={flagCode ?? FLAG_CODES[label]} label={label} />
      )}
      <span className="sh-league-name">{label}</span>
      {tag ? <span className={`sh-league-tag ${tag === "W" ? "is-w" : ""}`}>{tag}</span> : null}
      {meta ? <span className="sh-league-meta">{meta}</span> : null}
      <IconChevronDown size={14} className={`sh-league-chev ${active ? "is-up" : ""}`} />
    </button>
  );
}

function SideSection({ title, count, scroll, empty, children }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="sh-leagues">
      <SideHead
        count={count}
        collapsible={scroll}
        expanded={expanded}
        onToggle={() => setExpanded((value) => !value)}
      >
        {title}
      </SideHead>
      {empty ? (
        <div className="sh-side-empty">{empty}</div>
      ) : (
        <div className={`sh-league-list ${scroll && !expanded ? "sh-side-scroll" : ""}`}>
          {children}
        </div>
      )}
    </section>
  );
}

export function LeagueSidebar({
  title = "Popular Leagues",
  leagues = [],
  activeLeague = "all",
  onLeague,
  groupsBefore = [],
  groups = [],
}) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const contentId = useId();
  const renderGroups = (list) =>
    list.map((group) => (
      <SideSection
        key={group.title}
        title={group.title}
        count={group.showCount === false ? undefined : group.items.length}
        scroll={group.scroll}
        empty={group.empty}
      >
        {group.items.map((item) => (
          <SideRow
            key={item.key}
            continent={Object.hasOwn(CONTINENT_BADGES, item.label)}
            badge={item.badge}
            badgeColor={item.color}
            label={item.label}
            flagCode={item.flagCode}
            active={item.active}
            onClick={item.onClick}
            ariaLabel={item.ariaLabel}
            meta={item.meta}
            title={item.title}
          />
        ))}
      </SideSection>
    ));

  return (
    <aside className="sh-sidebar" id="section-filters" aria-label="Competition filters">
      <button
        type="button"
        className="sh-sidebar-toggle"
        aria-expanded={mobileExpanded}
        aria-controls={contentId}
        onClick={() => setMobileExpanded(value => !value)}
      >
        <span>🏆 Leagues &amp; filters</span>
        <span aria-hidden="true">{mobileExpanded ? "−" : "+"}</span>
      </button>
      <div id={contentId} className={`sh-sidebar-content ${mobileExpanded ? "is-open" : ""}`}>
      {renderGroups(groupsBefore)}

      <SideSection
        title={title}
        count={leagues.length}
        scroll
        empty={leagues.length ? null : "No competitions match these filters yet."}
      >
        {leagues.map((league) => {
          const active = activeLeague === league.id;
          return (
            <SideRow
              key={league.id}
              logo={league.logo ?? leagueCrest(league.id)}
              badge={league.short || league.name.slice(0, 3).toUpperCase()}
              badgeColor="var(--color-accent)"
              label={league.name}
              tag={league.tag}
              active={active}
              onClick={() => onLeague?.(league.id)}
              ariaLabel={`Competition: ${league.name}`}
            />
          );
        })}
      </SideSection>

      {renderGroups(groups)}
      </div>
    </aside>
  );
}
