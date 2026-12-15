// The per-match broadcast page — `/broadcasts/:source/:sport/:id`.
//
// This page exists so a broadcast can be linked to. The rules worth pinning:
//
//   • A cold link renders from one request. No listing is fetched to find the
//     fixture, because the URL already carries everything the detail call needs
//     and the detail payload carries the fixture.
//   • The source in the URL decides the endpoint. V1 and V2 ids are not
//     interchangeable, and V1 requires the category, which is the sport segment.
//   • A 404 is a dead link, not a bad connection: the provider prunes finished
//     fixtures, so the page says so and offers the listing instead of a retry.
//   • Nothing is claimed before it is known — no feed count, no play button that
//     cannot play, no invented score.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { BroadcastMatchPage } from './BroadcastMatchPage';
import { PlayCard } from '../components/broadcasts/PlayCard';
import { clearSportSrcCache, normalizeV1Match, normalizeV2Detail } from '../services/sportSrcStreams';

const V1_PATH = '/broadcasts/v1/football/river-plate-racing-club-2506259';
const V2_PATH = '/broadcasts/v2/football/river-plate-racing-club-ZjoxNDkzMjA2';

const V1_DETAIL = {
  success: true,
  data: {
    id: 'river-plate-racing-club-2506259',
    title: 'River Plate vs Racing Club',
    category: 'football',
    date: Date.now() - 600_000,
    poster: 'https://sportsrc.org/poster/riv.webp',
    teams: {
      home: { name: 'River Plate', badge: 'https://img.sportsrc.org/riv.png' },
      away: { name: 'Racing Club', badge: 'https://img.sportsrc.org/rac.png' },
    },
    sources: [
      { streamNo: 1, language: 'English - ESPN+', hd: true, embedUrl: 'https://e.test/1' },
      { streamNo: 2, language: 'Spanish', hd: false, embedUrl: 'https://e.test/2' },
    ],
  },
};

const V2_DETAIL = {
  success: true,
  data: {
    sources: [
      {
        streamNo: 1,
        language: 'English - Lola',
        hd: true,
        embedUrl: 'https://football77.org/embed/?id=a&source=lola',
      },
    ],
    match_info: {
      id: 'river-plate-racing-club-ZjoxNDkzMjA2',
      title: 'River Plate vs Racing Club',
      status: 'inprogress',
      status_detail: '1st half',
      timestamp: Date.now() - 600_000,
      score: { current: { home: 1, away: 0 } },
      teams: {
        home: { name: 'River Plate', badge: 'https://img.sportsrc.org/riv.png' },
        away: { name: 'Racing Club', badge: 'https://img.sportsrc.org/rac.png' },
      },
      league: { name: 'Liga Profesional Argentina', round: 'Clausura - 14' },
    },
    info: {
      venue: { stadium: 'El Monumental', city: 'Buenos Aires' },
      referee: { name: 'Andres Merlos' },
    },
  },
};

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

/** Route the two detail endpoints and record every URL asked for. */
function stubDetail(options: { v1?: () => Promise<Response>; v2?: () => Promise<Response> } = {}) {
  const calls: string[] = [];

  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);

    if (url.includes('/functions/v1/sportsrc')) {
      return options.v2 ? options.v2() : jsonResponse(V2_DETAIL);
    }
    if (url.includes('data=detail')) {
      return options.v1 ? options.v1() : jsonResponse(V1_DETAIL);
    }
    // Anything else means the page fetched something it should not have — a
    // listing, most likely. Answer 404 so a test that hits it fails loudly.
    return jsonResponse({ success: false, error: 'unexpected url' }, 404);
  });

  return calls;
}

function renderAt(path: string, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{pathname: path, state}]}>
      <Routes>
        <Route path="/broadcasts/:source/:sport/:id" element={<BroadcastMatchPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearSportSrcCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearSportSrcCache();
  document.title = '';
});

describe('BroadcastMatchPage — cold deep link', () => {
  it('renders a V2 fixture from one request and never asks for a listing', async () => {
    const calls = stubDetail();
    renderAt(V2_PATH);

    expect(
      await screen.findByRole('heading', { name: /river plate vs racing club/i }),
    ).toBeTruthy();

    // One call, and it is the detail call: the URL carried the id, the sport
    // and the source, so there is nothing to look up first.
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('type=detail');
    expect(calls[0]).not.toContain('type=matches');
  });

  it('renders the fixture row the detail payload carries', async () => {
    stubDetail();
    renderAt(V2_PATH);

    await screen.findByRole('heading', { name: /river plate vs racing club/i });

    expect(screen.getByText('Liga Profesional Argentina')).toBeTruthy();
    expect(screen.getByText('Clausura - 14')).toBeTruthy();
    expect(screen.getByText('1st half')).toBeTruthy();
  });

  it('names the fixture in the page title for shares and history', async () => {
    stubDetail();
    renderAt(V2_PATH);

    await screen.findByRole('heading', { name: /river plate vs racing club/i });

    // The title is set by an effect keyed on the resolved fixture, so it lands
    // one flush after the heading paints — waiting keeps this honest on a slow
    // runner without weakening what is asserted.
    await waitFor(() => expect(document.title).toContain('River Plate vs Racing Club'));
  });

  it('keeps the source from the URL — a V1 id is fetched with its category', async () => {
    const calls = stubDetail();
    renderAt(V1_PATH);

    await screen.findByRole('heading', { name: /river plate vs racing club/i });

    // V1 needs both `category` and `id`; `sport` is that category.
    expect(calls[0]).toContain('data=detail');
    expect(calls[0]).toContain('category=football');
    expect(calls[0]).toContain('id=river-plate-racing-club-2506259');
  });
});

describe('BroadcastMatchPage — player', () => {
  it('starts the first announced feed from the artwork', async () => {
    stubDetail();
    renderAt(V1_PATH);

    const watch = await screen.findByRole('button', { name: /watch now/i });
    // Nothing is playing yet: the slot shows the artwork.
    expect(screen.queryByTitle(/— English - ESPN\+/i)).toBeNull();

    fireEvent.click(watch);

    const iframe = await screen.findByTitle(/River Plate vs Racing Club — English - ESPN\+/i);
    expect(iframe.getAttribute('src')).toBe('https://e.test/1');
  });

  it('embeds the provider player without a sandbox attribute', async () => {
    stubDetail();
    renderAt(V1_PATH);

    fireEvent.click(await screen.findByRole('button', { name: /watch now/i }));

    const iframe = await screen.findByTitle(/English - ESPN\+/i);
    // The provider's integration note says `sandbox` breaks their player.
    expect(iframe.hasAttribute('sandbox')).toBe(false);
    expect(iframe.getAttribute('allow')).toContain('fullscreen');
  });

  it('switches feed when another language is picked', async () => {
    stubDetail();
    renderAt(V1_PATH);

    fireEvent.click(await screen.findByRole('button', { name: /watch now/i }));
    await screen.findByTitle(/English - ESPN\+/i);

    fireEvent.click(screen.getByText('Spanish'));

    const iframe = await screen.findByTitle(/Spanish/i);
    expect(iframe.getAttribute('src')).toBe('https://e.test/2');
  });

  it('says how many feeds are ready before playback starts', async () => {
    stubDetail();
    renderAt(V1_PATH);

    expect(await screen.findByText(/2 feeds ready · English - ESPN\+ HD/i)).toBeTruthy();
  });

  it('will not offer play until a feed exists', async () => {
    stubDetail({ v1: () => jsonResponse({ success: true, data: { sources: [] } }) });
    renderAt(V1_PATH);

    const preparing = await screen.findByRole('button', { name: /preparing/i });
    expect((preparing as HTMLButtonElement).disabled).toBe(true);
    // Short line on the artwork, the full reason in the feed panel — not the
    // same sentence twice on one screen.
    expect(screen.getByText(/no feeds announced yet/i)).toBeTruthy();
    expect(screen.getByText(/without any feeds/i)).toBeTruthy();
  });

  it('lists the venue and referee from the detail payload', async () => {
    stubDetail();
    renderAt(V2_PATH);

    expect(await screen.findByText('El Monumental, Buenos Aires')).toBeTruthy();
    expect(screen.getByText('Andres Merlos')).toBeTruthy();
  });
});

describe('BroadcastMatchPage — dead and broken links', () => {
  it('explains a pruned broadcast instead of blaming the connection', async () => {
    stubDetail({ v2: () => jsonResponse({ success: false, error: 'not found' }, 404) });
    renderAt(V2_PATH);

    expect(await screen.findByText(/no longer available/i)).toBeTruthy();
    // A dead link gets a way out, not a retry loop.
    expect(screen.getByRole('link', { name: /all broadcasts/i }).getAttribute('href')).toBe(
      '/broadcasts',
    );
    expect(screen.queryByText(/could not be loaded/i)).toBeNull();
  });

  it('offers a retry when the provider could not be reached', async () => {
    let attempts = 0;
    stubDetail({
      v2: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new TypeError('Failed to fetch'))
          : jsonResponse(V2_DETAIL);
      },
    });
    renderAt(V2_PATH);

    expect(await screen.findByText(/could not be loaded/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(
      await screen.findByRole('heading', { name: /river plate vs racing club/i }),
    ).toBeTruthy();
  });

  it('refuses a URL that cannot address a broadcast', async () => {
    const calls = stubDetail();
    renderAt('/broadcasts/v9/football/whatever');

    expect(await screen.findByText(/not valid/i)).toBeTruthy();
    // Nothing was asked of the provider for a link we cannot even resolve.
    expect(calls).toHaveLength(0);
  });

  it('refuses a sport that is not a provider category', async () => {
    // V1 takes the sport as its `category=` parameter, so anything that is not
    // a slug would be re-sent to the provider as a made-up category.
    const calls = stubDetail();
    renderAt('/broadcasts/v1/Football/river-plate');

    expect(await screen.findByText(/not valid/i)).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});


describe('V1 non-football card playback intent',()=>{
 const path=V1_PATH.replace('/football/','/basketball/');
 const data={...V1_DETAIL,data:{...V1_DETAIL.data,category:'basketball'}};
 const intent={broadcastPlayback:{source:'v1',sport:'basketball',id:V1_DETAIL.data.id}};
 it('starts the first feed after a real card click, not while the grid is visible',async()=>{
  const calls=stubDetail({v1:()=>jsonResponse(data)});
  const match=normalizeV1Match(data.data,0,Date.now())!;
  const {container}=render(<MemoryRouter initialEntries={['/cards']}><Routes><Route path="/cards" element={<PlayCard match={match}/>}/><Route path="/broadcasts/:source/:sport/:id" element={<BroadcastMatchPage/>}/></Routes></MemoryRouter>);
  expect(calls).toHaveLength(0);expect(container.querySelector('iframe')).toBeNull();expect(container.querySelector('img[src="https://sportsrc.org/poster/riv.webp"]')).toBeTruthy();
  fireEvent.click(screen.getByRole('link',{name:/River Plate vs Racing Club/i}));
  const iframe=await screen.findByTitle(/English - ESPN\+/i);expect(iframe.getAttribute('src')).toBe('https://e.test/1');expect(iframe.getAttribute('allow')).toContain('autoplay');expect(calls).toHaveLength(1);expect(calls[0]).toContain('category=basketball');
  expect(screen.getByText(/press Play inside the provider player/i)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/Spanish/i}));expect((await screen.findByTitle(/Spanish/i)).getAttribute('src')).toBe('https://e.test/2');
 });
 it('keeps cold non-football links manual',async()=>{
  stubDetail({v1:()=>jsonResponse(data)});const {container}=renderAt(path);
  await screen.findByRole('button',{name:'Watch now'});expect(container.querySelector('iframe')).toBeNull();
 });
 it.each([V1_PATH])('keeps V1 football fallback manually selected: %s',async footballPath=>{
  stubDetail();const source=footballPath.includes('/v2/')?'v2':'v1';const id=source==='v2'?V2_DETAIL.data.match_info.id:V1_DETAIL.data.id;
  const {container}=renderAt(footballPath,{broadcastPlayback:{source,sport:'football',id}});
  await screen.findByRole('button',{name:'Watch now'});expect(container.querySelector('iframe')).toBeNull();
 });
 it('ignores intent for a different fixture',async()=>{
  stubDetail({v1:()=>jsonResponse(data)});const {container}=renderAt(path,{broadcastPlayback:{...intent.broadcastPlayback,id:'another-fixture'}});
  await screen.findByRole('button',{name:'Watch now'});expect(container.querySelector('iframe')).toBeNull();
 });
 it('does not create a player when no feeds were announced',async()=>{
  stubDetail({v1:()=>jsonResponse({...data,data:{...data.data,sources:[]}})});const {container}=renderAt(path,intent);
  await screen.findByText(/No feeds announced yet/i);expect(container.querySelector('iframe')).toBeNull();
 });
 it('removes the previous player immediately while the next fixture detail is pending',async()=>{
  let count=0;let finishNext:(value:Response)=>void=()=>{};
  stubDetail({v1:()=>{count++;return count===1?jsonResponse(data):new Promise<Response>(resolve=>{finishNext=resolve;});}});
  const nextId='next-fixture';const nextPath=path.replace(data.data.id,nextId);
  const {container}=render(<MemoryRouter initialEntries={[{pathname:path,state:intent}]}><Link to={nextPath} state={{broadcastPlayback:{source:'v1',sport:'basketball',id:nextId}}}>Next fixture</Link><Routes><Route path="/broadcasts/:source/:sport/:id" element={<BroadcastMatchPage/>}/></Routes></MemoryRouter>);
  await screen.findByTitle(/English - ESPN\+/i);fireEvent.click(screen.getByRole('link',{name:'Next fixture'}));
  await waitFor(()=>expect(count).toBe(2));expect(container.querySelector('iframe')).toBeNull();
  finishNext(new Response(JSON.stringify({...data,data:{...data.data,id:nextId,sources:[{...data.data.sources[0],embedUrl:'https://e.test/next'}]}})));
  await waitFor(()=>expect(container.querySelector('iframe')?.getAttribute('src')).toBe('https://e.test/next'));
 });

});


describe('V3-proxied football card click-to-start',()=>{
 it('loads exactly one proxy detail and first player after a card click',async()=>{
  const calls=stubDetail();const match=normalizeV2Detail(V2_DETAIL,'football').match!;
  const {container}=render(<MemoryRouter initialEntries={['/cards']}><Routes><Route path="/cards" element={<PlayCard match={match}/>}/><Route path="/broadcasts/:source/:sport/:id" element={<BroadcastMatchPage/>}/></Routes></MemoryRouter>);
  expect(calls).toHaveLength(0);expect(container.querySelector('iframe')).toBeNull();
  fireEvent.click(screen.getByRole('link',{name:/River Plate vs Racing Club/i}));
  const iframe=await screen.findByTitle(/English - Lola/i);expect(iframe.getAttribute('src')).toBe('https://football77.org/embed/?id=a&source=lola');expect(iframe.getAttribute('allow')).toContain('autoplay');
  expect(calls).toHaveLength(1);expect(calls[0]).toContain('/functions/v1/sportsrc');expect(calls[0]).toContain('type=detail');expect(calls[0]).not.toContain('type=matches');
  expect(screen.getByText(/press Play inside the provider player/i)).toBeTruthy();
 });
 it('keeps cold football deep links manual',async()=>{
  stubDetail();const {container}=renderAt(V2_PATH);await screen.findByRole('button',{name:'Watch now'});expect(container.querySelector('iframe')).toBeNull();
 });
 it('rejects a playback intent belonging to another source',async()=>{
  stubDetail();const {container}=renderAt(V2_PATH,{broadcastPlayback:{source:'v1',sport:'football',id:V2_DETAIL.data.match_info.id}});
  await screen.findByRole('button',{name:'Watch now'});expect(container.querySelector('iframe')).toBeNull();
 });
 it('does not create an automatic player when V3 announces no feeds',async()=>{
  stubDetail({v2:()=>jsonResponse({...V2_DETAIL,data:{...V2_DETAIL.data,sources:[]}})});
  const {container}=renderAt(V2_PATH,{broadcastPlayback:{source:'v2',sport:'football',id:V2_DETAIL.data.match_info.id}});
  await screen.findByText(/No feeds announced yet/i);expect(container.querySelector('iframe')).toBeNull();
 });
});

describe('V3.5 — signed embed tickets and locked competitions', () => {
  const LOCKED_DETAIL = {
    success: true,
    data: {
      match_info: {
        id: 'monza-u20-empoli-u20-ZjoxNTY5NDgxOjI2OGFlMTE2Nzk',
        title: 'Monza U20 vs Empoli U20',
        status: 'notstarted',
        status_detail: 'Not started',
        timestamp: Date.now() + 3_600_000,
        score: { current: { home: null, away: null }, display: '- - -' },
        teams: { home: { name: 'Monza U20' }, away: { name: 'Empoli U20' } },
        league: { name: 'Campionato Primavera - 1', country: 'Italy', locked: true },
      },
      sources: [
        { id: 'stream-1', streamNo: 1, embedUrl: '', source: 'lola', hd: true, language: 'Unknown' },
      ],
    },
  };
  const LOCKED_PATH = '/broadcasts/v2/football/monza-u20-empoli-u20-ZjoxNTY5NDgxOjI2OGFlMTE2Nzk';

  it('explains a locked competition instead of claiming there are no feeds', async () => {
    stubDetail({ v2: () => jsonResponse(LOCKED_DETAIL) });
    const { container } = renderAt(LOCKED_PATH);

    // The fixture header still renders from the same response.
    expect(await screen.findByRole('heading', { name: /monza u20 vs empoli u20/i })).toBeTruthy();
    expect(screen.getByText(/not available on this plan/i)).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/withholds the play link/i);
    // No empty iframe, no Watch now button, and no "no feeds" misdiagnosis.
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('button', { name: /watch now/i })).toBeNull();
    expect(screen.queryByText(/without any feeds/i)).toBeNull();
  });

  it('re-requests detail when the cached signed link has expired before it is opened', async () => {
    const expiredAt = Math.floor((Date.now() - 60_000) / 1000);
    const freshAt = Math.floor((Date.now() + 5 * 60_000) / 1000);
    let calls = 0;
    const detailWith = (embedUrl: string, expiresAt: number) => ({
      ...V2_DETAIL,
      data: {
        ...V2_DETAIL.data,
        sources: [{ ...V2_DETAIL.data.sources[0], embedUrl, expiresAt }],
      },
    });
    const stub = stubDetail({
      v2: () => {
        calls += 1;
        return jsonResponse(
          calls === 1
            ? detailWith('https://football77.org/embed-v3/?ticket=stale', expiredAt)
            : detailWith('https://football77.org/embed-v3/?ticket=fresh', freshAt),
        );
      },
    });
    const { container } = renderAt(V2_PATH);

    const watch = await screen.findByRole('button', { name: /watch now/i });
    expect(container.querySelector('iframe')).toBeNull();
    expect(stub).toHaveLength(1);

    fireEvent.click(watch);

    const iframe = await screen.findByTitle(/English - Lola/i);
    expect(iframe.getAttribute('src')).toBe('https://football77.org/embed-v3/?ticket=fresh');
    expect(stub).toHaveLength(2);
    expect(stub.every((url) => url.includes('type=detail'))).toBe(true);
  });

  it('offers no "open in new tab" link, because the provider refuses a top-level open', async () => {
    stubDetail();
    renderAt(V1_PATH);

    fireEvent.click(await screen.findByRole('button', { name: /watch now/i }));
    await screen.findByTitle(/English - ESPN\+/i);

    expect(screen.queryByRole('link', { name: /open in new tab/i })).toBeNull();
  });
});
