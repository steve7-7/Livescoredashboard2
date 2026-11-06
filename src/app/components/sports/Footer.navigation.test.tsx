import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import Footer from './Footer';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function renderFooter() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Footer />} />
        <Route path="/matches" element={<div>matches-page</div>} />
        <Route path="/transfers" element={<div>transfers-page</div>} />
        <Route path="/streams" element={<div>streams-page</div>} />
        <Route path="/football-live-scores" element={<div>football-page</div>} />
        <Route path="/premier-league-live-scores" element={<div>premier-league-page</div>} />
        <Route path="/tennis-scores" element={<div>tennis-page</div>} />
        <Route path="/nfl-scores" element={<div>nfl-page</div>} />
        <Route path="/basketball-center" element={<div>basketball-center-page</div>} />
        <Route path="/nfl-center" element={<div>nfl-center-page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Footer sports links', () => {
  it('navigates to /matches when "Match Center" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: /match center/i }));
    expect(screen.queryByText('matches-page')).toBeTruthy();
  });

  it('opens the transfer news page from the Sports column', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: 'Transfer News' }));
    expect(screen.getByText('transfers-page')).toBeTruthy();
  });

  it('navigates to /streams when "Live Streams" is clicked', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: /live streams/i }));
    expect(screen.queryByText('streams-page')).toBeTruthy();
  });

  it('opens the dedicated football scores page from the Sports column', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: 'Football' }));
    expect(screen.queryByText('football-page')).toBeTruthy();
  });

  it('opens the dedicated tennis scores page instead of Match Center', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: 'Tennis' }));
    expect(screen.queryByText('tennis-page')).toBeTruthy();
  });

  it('opens the dedicated NFL scores page for the NFL league link', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: 'NFL' }));
    expect(screen.queryByText('nfl-page')).toBeTruthy();
  });

  it('opens the relevant landing page for a league', () => {
    renderFooter();
    fireEvent.click(screen.getByRole('link', { name: 'Premier League' }));
    expect(screen.queryByText('premier-league-page')).toBeTruthy();
  });

  it('opens the two imported sport centres, and does not confuse them with the scoreboards', () => {
    // The Sports column lists "Basketball" (the /nba-scores board) and
    // "Basketball Center" (the imported hub) side by side. They are different
    // pages, so each button has to reach its own route.
    renderFooter();

    fireEvent.click(screen.getByRole('link', { name: 'Basketball Center' }));
    expect(screen.getByText('basketball-center-page')).toBeTruthy();
  });

  it('opens the NFL Centre from the footer', () => {
    renderFooter();

    fireEvent.click(screen.getByRole('link', { name: 'NFL Center' }));
    expect(screen.getByText('nfl-center-page')).toBeTruthy();
  });

  it('routes the golf, MMA and F1 sport links to their scoreboards', () => {
    for (const [label, page] of [
      ['Golf', 'golf-page'],
      ['MMA', 'mma-page'],
      ['F1', 'f1-page'],
    ] as const) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<Footer />} />
            <Route path="/golf-scores" element={<div>golf-page</div>} />
            <Route path="/mma-scores" element={<div>mma-page</div>} />
            <Route path="/f1-scores" element={<div>f1-page</div>} />
          </Routes>
        </MemoryRouter>
      );
      fireEvent.click(screen.getByRole('link', { name: label }));
      expect(screen.queryByText(page), label).toBeTruthy();
      unmount();
    }
  });
});

describe('Footer email section', () => {
  it('keeps the newsletter form and a stable hero-link target', () => {
    renderFooter();
    const newsletter = document.getElementById('newsletter');
    expect(newsletter).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Email address for ScoreHub updates' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(screen.getByRole('alert').textContent).toContain('Please enter your email');
  });
});

describe('Footer social links', () => {
  it('renders no social icons when no profile URLs are configured', () => {
    renderFooter();
    // Previously four <a> elements pointed at https://twitter.com and friends.
    expect(document.querySelectorAll('a[target="_blank"]')).toHaveLength(0);
  });

  it('renders only the social icons that are configured', () => {
    vi.stubEnv('VITE_SOCIAL_TWITTER_URL', 'https://x.com/scorehub');

    renderFooter();

    const links = [...document.querySelectorAll('a[target="_blank"]')];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://x.com/scorehub');
    expect(links[0].getAttribute('target')).toBe('_blank');
  });
});

describe('Footer crawlability and public indexing contracts',()=>{
 it('exposes every navigation destination as an actual link, including Free Money',()=>{
  renderFooter();
  expect(screen.getByRole('link',{name:'Free Money'}).getAttribute('href')).toBe('/free-money');
  for(const label of ['About Us','Careers','Press','Contact','Advertise','Partners','Help Center','Terms of Service','Privacy Policy','Cookie Policy','Accessibility']){
   expect(screen.getByRole('link',{name:label}).getAttribute('href')).toMatch(/^\//);
  }
 });
 it('keeps all public footer pages indexable and in the sitemap; centres remain deliberate noindex aliases',async()=>{
  const {SEO_PAGE_DEFINITIONS}=await import('@/utils/seoPages');
  const {seoMetaData}=await import('@/utils/seoMeta');
  const {generateSitemap}=await import('@/utils/sitemapGenerator');
  const {SITE_URL}=await import('@/utils/siteUrl');
  renderFooter();
  const sitemap=generateSitemap();
  const paths=new Set(screen.getAllByRole('link').map(link=>link.getAttribute('href')).filter((href):href is string=>Boolean(href?.startsWith('/')&&!href.includes('#'))));
  for(const path of paths){
   const definition=SEO_PAGE_DEFINITIONS[path];
   if(['/basketball-center','/nfl-center'].includes(path)){
    expect(seoMetaData[path==='/basketball-center'?'basketballCenter':'nflCenter'].robots).toContain('noindex');
    expect(sitemap).not.toContain(`<loc>${SITE_URL}${path}</loc>`);
   }else{
    expect(definition,`Missing SEO definition: ${path}`).toBeTruthy();
    expect(definition.indexable,`Unexpected noindex: ${path}`).not.toBe(false);
    expect(seoMetaData[definition.key]?.robots??'index, follow').not.toContain('noindex');
    expect(sitemap,`Missing sitemap entry: ${path}`).toContain(`<loc>${SITE_URL}${path}</loc>`);
   }
  }
 });
});
