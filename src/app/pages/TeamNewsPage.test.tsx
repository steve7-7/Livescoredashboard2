import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { NewsArticle } from '@/app/data/sportsData';
import { ALL_CLUB_HUBS, teamNewsPath } from '@/app/data/teamHubs';
import { SITE_URL } from '@/utils/siteUrl';

/**
 * The per-club news hub (/team/arsenal → "Arsenal News"). The data hook is
 * stubbed — this tests club resolution, the tagged/keyword story selection
 * and the unknown-club fallback, not ESPN.
 */

const mockNews = vi.hoisted(() => ({
  articles: [] as NewsArticle[],
  source: 'espn-live',
  loading: false,
  refresh: vi.fn(),
}));

vi.mock('@/app/components/sports/useNewsHook', () => ({
  useNews: () => mockNews,
}));

// The matches rail polls ESPN's team-schedule endpoint; keep page tests
// offline — the rail has its own component tests.
vi.mock('@/app/services/espnSchedule', () => ({
  fetchTeamSchedule: vi.fn(async () => []),
}));

const { TeamNewsPage } = await import('./TeamNewsPage');

function article(overrides: Partial<NewsArticle> & { id: number; title: string }): NewsArticle {
  return {
    excerpt: 'Summary text for the story.',
    image: '',
    category: 'Premier League',
    author: 'ESPN',
    time: 'an hour ago',
    readTime: '2 min read',
    ...overrides,
  };
}

const ARTICLES: NewsArticle[] = [
  article({
    id: 1,
    title: 'Arsenal step up winger interest',
    teamTags: [{ id: '359', name: 'Arsenal' }],
  }),
  article({
    id: 2,
    title: 'Chelsea strengthen midfield',
    teamTags: [{ id: '363', name: 'Chelsea' }],
  }),
  article({ id: 3, title: 'Gunners wrap up academy deal' }),
];

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/team/:teamSlug" element={<TeamNewsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockNews.articles = ARTICLES;
  mockNews.source = 'espn-live';
  mockNews.loading = false;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TeamNewsPage', () => {
  it('renders the club name, crest and blurb for a known slug', () => {
    renderAt('/team/arsenal');
    expect(screen.getByRole('heading', { level: 1, name: 'Arsenal News' })).toBeTruthy();
    expect(screen.getByAltText('Arsenal crest')).toBeTruthy();
    expect(
      screen.getByText(/Every Arsenal story tracked on ScoreHub/i),
    ).toBeTruthy();
    expect(screen.getByText(/1 story tracked|2 stories tracked/)).toBeTruthy();
  });

  it('links back to the directory and the club league without altering its canonical', () => {
    renderAt('/team/arsenal');
    const hub = ALL_CLUB_HUBS.find(team=>team.slug==='arsenal')!;
    expect(screen.getByRole('link',{name:'All teams'}).getAttribute('href')).toBe('/teams');
    expect(screen.getByRole('link',{name:`${hub.leagueLabel} teams`}).getAttribute('href')).toBe(`/teams#league-${hub.sportPath}/${hub.leagueSlug}`);
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE_URL}/team/arsenal`);
  });

  it('shows tagged stories and keyword matches, never other clubs', () => {
    renderAt('/team/arsenal');
    expect(screen.getByText('Arsenal step up winger interest')).toBeTruthy();
    // Untagged seed story caught by the "Gunners" keyword fallback.
    expect(screen.getByText('Gunners wrap up academy deal')).toBeTruthy();
    // Chelsea-tagged story must not leak onto the Arsenal page.
    expect(screen.queryByText('Chelsea strengthen midfield')).toBeNull();
  });

  it('resolves every covered club slug to its own page', () => {
    renderAt('/team/manchester-united');
    expect(screen.getByRole('heading', { level: 1, name: 'Manchester United News' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'More club news pages' })).toBeTruthy();
  });

  it('links to the other club pages from the bottom nav', () => {
    renderAt('/team/arsenal');
    const nav = screen.getByRole('navigation', { name: 'More club news pages' });
    expect(nav.querySelector('a[href="/team/chelsea"]')).toBeTruthy();
    // The current club is not offered as "more".
    expect(nav.querySelector('a[href="/team/arsenal"]')).toBeNull();
  });

  it('offers a recovery path for unknown club slugs', () => {
    renderAt('/team/not-a-club'); // no such hub in the registry
    expect(screen.getByRole('heading', { level: 1, name: 'Club not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /All sports news/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Arsenal/i })).toBeTruthy();
  });

  it('shows the empty state when the feed carries no club stories', () => {
    mockNews.articles = [ARTICLES[1]];
    renderAt('/team/arsenal');
    expect(screen.queryByText('Arsenal step up winger interest')).toBeNull();
    expect(screen.getByText(/No Arsenal stories right now/i)).toBeTruthy();
  });

  it('can trigger a feed refresh', () => {
    renderAt('/team/arsenal');
    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));
    expect(mockNews.refresh).toHaveBeenCalled();
  });
});

describe('team page SEO', () => {
  const headMeta = (name: string) =>
    document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? '';

  it('serves the club title, description, canonical and index robots', () => {
    renderAt('/team/arsenal');
    const hub = ALL_CLUB_HUBS.find((t) => t.slug === 'arsenal')!;
    expect(document.title).toBe(`${hub.name} News — Latest Headlines & Updates | ScoreHub`);
    expect(headMeta('description')).toBe(hub.blurb);
    expect(headMeta('keywords')).toContain('Arsenal news');
    expect(headMeta('robots')).toBe('index, follow');
    const canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    expect(canonical.href).toBe(`${SITE_URL}${teamNewsPath('arsenal')}`);
  });

  it('emits the club FAQ structured data from the SEO registry', () => {
    renderAt('/team/chelsea');
    const jsonld = document.getElementById('scorehub-seo-jsonld');
    expect(jsonld).toBeTruthy();
    const graph = JSON.parse(jsonld!.textContent || '');
    expect(JSON.stringify(graph)).toContain('FAQPage');
    expect(JSON.stringify(graph)).toContain('Where can I read the latest Chelsea news?');
  });

  it('serves the basketball social card for basketball clubs', () => {
    renderAt('/team/los-angeles-lakers');
    const og = document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '';
    expect(og).toContain('og-image-basketball.jpg');
  });

  it('keeps the default card for football clubs', () => {
    renderAt('/team/arsenal');
    const og = document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '';
    expect(og).not.toContain('og-image-basketball.jpg');
  });

  it('serves noindex when the registry gates the club with indexable: false', () => {
    const hub = ALL_CLUB_HUBS.find((t) => t.slug === 'arsenal')!;
    const original = hub.indexable;
    hub.indexable = false;
    try {
      renderAt('/team/arsenal');
      expect(headMeta('robots')).toBe('noindex, nofollow');
    } finally {
      hub.indexable = original;
    }
  });
});
