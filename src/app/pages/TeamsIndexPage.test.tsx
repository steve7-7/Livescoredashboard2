import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ALL_CLUB_HUBS, teamNewsPath, type TeamHub } from '../data/teamHubs';
import { SITE_URL } from '@/utils/siteUrl';
import { TeamsIndexPage, groupClubsByLeague } from './TeamsIndexPage';

/**
 * The club index (/teams) is the hub the thirty `/team/*` pages hang off. Its
 * job is coverage, not decoration: if a club is missing from this list it is
 * missing its only guaranteed inbound link, and the orphan problem comes back.
 */

afterEach(cleanup);

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/teams']}>
      <TeamsIndexPage />
    </MemoryRouter>,
  );
}

describe('groupClubsByLeague', () => {
  const club = (slug: string, leagueSlug: string, indexable?: boolean): TeamHub => ({
    slug,
    name: slug,
    shortName: slug,
    abbr: slug.slice(0, 3).toUpperCase(),
    espnTeamId: slug,
    sportPath: 'soccer',
    leagueSlug,
    leagueLabel: `${leagueSlug} label`,
    color: '#000000',
    crest: '',
    keywords: [slug],
    blurb: `${slug} blurb`,
    ...(indexable === false ? { indexable: false } : {}),
  });

  it('groups in registry order and keeps first-seen league order', () => {
    const groups = groupClubsByLeague([
      club('a', 'eng.1'),
      club('b', 'esp.1'),
      club('c', 'eng.1'),
    ]);

    expect(groups.map((group) => group.key)).toEqual(['soccer/eng.1', 'soccer/esp.1']);
    expect(groups[0].clubs.map((entry) => entry.slug)).toEqual(['a', 'c']);
    expect(groups[1].label).toBe('esp.1 label');
  });

  it('drops clubs that are still gated', () => {
    const groups = groupClubsByLeague([club('a', 'eng.1'), club('hidden', 'eng.1', false)]);
    expect(groups.flatMap((group) => group.clubs.map((entry) => entry.slug))).toEqual(['a']);
  });

  it('returns nothing for an empty registry rather than a phantom group', () => {
    expect(groupClubsByLeague([])).toEqual([]);
  });
});

describe('TeamsIndexPage', () => {
  it('renders a link to every indexable club', () => {
    renderPage();

    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    for (const hub of ALL_CLUB_HUBS.filter((entry) => entry.indexable !== false)) {
      expect(links, `missing a link to ${hub.slug}`).toContain(teamNewsPath(hub.slug));
    }
  });

  it('does not link to a club that is still gated', () => {
    renderPage();
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    for (const hub of ALL_CLUB_HUBS.filter((entry) => entry.indexable === false)) {
      expect(links).not.toContain(teamNewsPath(hub.slug));
    }
  });

  it('heads every league it covers', () => {
    renderPage();
    const leagues = new Set(
      ALL_CLUB_HUBS.filter((hub) => hub.indexable !== false).map((hub) => hub.leagueLabel),
    );
    for (const label of leagues) {
      expect(screen.getByRole('heading', { level: 2, name: label }), `no ${label} heading`).toBeTruthy();
    }
  });

  it('sets the canonical /teams metadata', () => {
    renderPage();
    const canonical = document.querySelector('link[rel="canonical"]');
    expect(canonical?.getAttribute('href')).toBe(`${SITE_URL}/teams`);
    expect(document.title).toContain('Club News');
  });

  it('counts the clubs it lists', () => {
    renderPage();
    const total = ALL_CLUB_HUBS.filter((hub) => hub.indexable !== false).length;
    expect(screen.getByText(new RegExp(`${total} clubs`))).toBeTruthy();
  });

  it('points readers at the news hub and the match center', () => {
    renderPage();
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toContain('/sports-news');
    expect(links).toContain('/matches');
  });

  it('shows each club’s own blurb rather than a stamped template', () => {
    // The hub page is only worth indexing if it says something per club; the
    // blurb comes from the registry.
    renderPage();
    const arsenal = ALL_CLUB_HUBS.find((hub) => hub.slug === 'arsenal')!;
    const link = screen.getAllByRole('link').find((entry) => entry.getAttribute('href') === teamNewsPath('arsenal'))!;
    expect(within(link).getByText(arsenal.blurb)).toBeTruthy();
  });
});

describe('team directory discovery controls', () => {
  it('searches names and abbreviations without changing card destinations', () => {
    renderPage();
    fireEvent.change(screen.getByRole('searchbox', {name: 'Search teams'}), {target:{value:'  aRsEnAl  '}});
    expect(screen.getByRole('status').textContent).toContain('Showing 1 of');
    expect(document.querySelectorAll('a[href="/team/arsenal"]')).toHaveLength(1);
    expect(document.querySelector('a[href="/team/chelsea"]')).toBeNull();
    const club = ALL_CLUB_HUBS.find(hub=>hub.slug==='arsenal')!;
    fireEvent.change(screen.getByRole('searchbox'), {target:{value:club.abbr}});
    expect(document.querySelector('a[href="/team/arsenal"]')).toBeTruthy();
  });
  it('combines sport and league filters, and resets league on sport changes', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Sport'), {target:{value:'football'}});
    expect(screen.getAllByRole('option').some(option=>option.textContent==='NFL')).toBe(true);
    fireEvent.change(screen.getByLabelText('League'), {target:{value:'football/nfl'}});
    expect(document.querySelector('a[href="/team/arsenal"]')).toBeNull();
    expect(document.querySelector('a[href="/team/kansas-city-chiefs"]')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Sport'), {target:{value:'soccer'}});
    expect((screen.getByLabelText('League') as HTMLSelectElement).value).toBe('all');
    expect(document.querySelector('a[href="/team/arsenal"]')).toBeTruthy();
  });
  it('handles no results and restores every team on clear', () => {
    renderPage();
    fireEvent.change(screen.getByRole('searchbox'), {target:{value:'no-such-team-zz'}});
    expect(screen.getByText(/No teams match your filters/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Clear filters'}));
    for (const club of ALL_CLUB_HUBS.filter(hub=>hub.indexable!==false)) {
      expect(document.querySelector(`a[href="${teamNewsPath(club.slug)}"]`)).toBeTruthy();
    }
  });
  it('toggles mobile groups while retaining their crawlable team links', () => {
    renderPage();
    const group = groupClubsByLeague(ALL_CLUB_HUBS)[0];
    const button = screen.getByRole('button',{name:`Expand ${group.label}`});
    const content = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(content.className).toContain('hidden sm:grid');
    expect(content.querySelectorAll('a')).toHaveLength(group.clubs.length);
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
  it('opens the league linked from a team page', () => {
    const group = groupClubsByLeague(ALL_CLUB_HUBS)[0];
    render(<MemoryRouter initialEntries={[`/teams#league-${group.key}`]}><TeamsIndexPage/></MemoryRouter>);
    expect(screen.getByRole('button',{name:`Collapse ${group.label}`}).getAttribute('aria-expanded')).toBe('true');
  });
});
