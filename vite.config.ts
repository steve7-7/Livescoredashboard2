import { defineConfig, loadEnv } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import { escapeHtml } from './src/utils/escapeHtml'
import { fetchNbaSnapshot, renderNbaSnapshotSection, renderNbaTonightLine } from './src/utils/nbaSnapshot'
import {
  fetchNflSnapshot,
  renderNflScheduleLine,
  renderNflSnapshotSection,
} from './src/utils/nflSnapshot'
import { fetchTeamSnapshots, renderTeamSnapshotSection } from './src/utils/teamSnapshot'
import { generateSitemap } from './src/utils/sitemapGenerator'
import { SITE_URL, absoluteImageUrl } from './src/utils/siteUrl'
import { SEO_PAGE_DEFINITIONS, type SeoPageDefinition } from './src/utils/seoPages'
import { breadcrumbLabel } from './src/utils/seoLabels'
import { ALL_CLUB_HUBS } from './src/app/data/teamHubs'
import type { NbaSnapshot } from './src/utils/nbaSnapshot'
import { nflSnapshotSlate } from './src/utils/nflSnapshot'
import { nflSlateStructuredData } from './src/utils/nflStructuredData'
import type { NflSnapshot } from './src/utils/nflSnapshot'
import type { TeamSnapshotMap } from './src/utils/teamSnapshot'
import latestHighlights from './api/highlights/latest'
import trendingMatches from './api/matches/trending'
import basketballMatches from './api/matches/basketball'
import scoreboard from './api/matches/scoreboard'
import oddsApi from './api/matches/odds'
import leagueLeaders from './api/leaders'
import espnApi from './api/espn'


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

function sitemapGenerator(siteUrl: string) {
  return {
    name: 'sitemap-generator',
    writeBundle() {
      const dist = path.resolve(__dirname, 'dist')
      const sitemap = generateSitemap(siteUrl)
      fs.mkdirSync(dist, { recursive: true })
      fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemap)

      // Keep robots.txt aligned with the same canonical origin when a custom
      // domain is supplied through VITE_SITE_URL.
      const robotsSource = fs.readFileSync(path.resolve(__dirname, 'public', 'robots.txt'), 'utf8')
      const robots = robotsSource.replace(/^Sitemap:\s*\S+/im, `Sitemap: ${siteUrl}/sitemap.xml`)
        .replace(/^Sitemap:\s*\S+\/sport-match-sitemap\.xml$/im, `Sitemap: ${siteUrl}/sport-match-sitemap.xml`)
      fs.writeFileSync(path.join(dist, 'robots.txt'), robots)
    },
  }
}

const escapeJsonForHtml = (value: unknown) =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')

function createSeoJsonLd(
  page: SeoPageDefinition,
  siteUrl: string,
  /**
   * Extra nodes describing the page's own data (the NFL slate). They describe
   * the list `renderSeoFallback` puts in the document, and the page rebuilds
   * the same node from the games it renders once it hydrates — the two are the
   * same builder, so the markup never contradicts the page.
   */
  extras: Record<string, unknown>[] = [],
) {
  const canonical = `${siteUrl}${page.path}`
  const parts = page.path.split('/').filter(Boolean)
  const breadcrumbItems = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/` },
    ...parts.map((part, index) => ({
      '@type': 'ListItem',
      position: index + 2,
      name: breadcrumbLabel(part),
      item: `${siteUrl}/${parts.slice(0, index + 1).join('/')}`,
    })),
  ]

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: 'ScoreHub',
        url: siteUrl,
        logo: `${siteUrl}/og-image.png`,
      },
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        name: 'ScoreHub',
        url: siteUrl,
        publisher: { '@id': `${siteUrl}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${siteUrl}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'CollectionPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: page.title,
        description: page.description,
        // The page's own image as structured data. This is the surface Google
        // reads — it ignores og:image, which is for social previews.
        image: absoluteImageUrl(page.ogImage || '/og-image.png', siteUrl),
        isPartOf: { '@id': `${siteUrl}/#website` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonical}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
      ...(page.faqs?.length
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${canonical}#faq`,
              mainEntity: page.faqs.map((faq) => ({
                '@type': 'Question',
                name: faq.question,
                acceptedAnswer: { '@type': 'Answer', text: faq.answer },
              })),
            },
          ]
        : []),
      ...extras,
    ],
  }
}

/**
 * Prerender-only extras for one page: the build-time basketball snapshot
 * (roadmap 3.3) and its one-paragraph summary line (3.5), plus the club
 * snapshot (results, fixtures, headlines) for `/team/*`.
 *
 * Each block is empty for every page that does not own it, and empty whenever
 * the build had no data for it — so a page with no snapshot keeps the exact
 * markup it had before the snapshot support existed.
 */
function renderSeoExtras(
  page: SeoPageDefinition,
  snapshot: NbaSnapshot | null,
  teamSnapshots: TeamSnapshotMap = {},
  nflSnapshot: NflSnapshot | null = null,
) {
  const clubSnapshot = page.path.startsWith('/team/')
    ? teamSnapshots[page.path.slice('/team/'.length)]
    : undefined

  return {
    // Each block carries its own leading newline and indentation: when there is
    // no snapshot the prerendered document must stay byte-identical to a build
    // without the snapshot support, not gain a whitespace-only line.
    tonight:
      page.path === '/nba-scores' && snapshot
        ? `\n      ${renderNbaTonightLine(snapshot)}`
        : '',
    snapshot:
      page.path === '/nba-scores' && snapshot
        ? `\n      ${renderNbaSnapshotSection(snapshot)}`
        : '',
    team: clubSnapshot ? `\n      ${renderTeamSnapshotSection(clubSnapshot)}` : '',
    // The NFL page is the site's biggest impression earner and its thinnest
    // prerender; this is the block that gives a crawler the real week.
    nflTonight:
      page.path === '/nfl-scores' && nflSnapshot
        ? `\n      ${renderNflScheduleLine(nflSnapshot)}`
        : '',
    nfl:
      page.path === '/nfl-scores' && nflSnapshot
        ? `\n      ${renderNflSnapshotSection(nflSnapshot)}`
        : '',
  }
}

function renderSeoFallback(
  page: SeoPageDefinition,
  siteUrl: string,
  extras: {
    tonight: string;
    snapshot: string;
    team?: string;
    nflTonight?: string;
    nfl?: string;
  } = {
    tonight: '',
    snapshot: '',
    team: '',
  },
) {
  const links = page.links
    .map(
      (link) => `<li class="seo-prerender__link">
        <a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>
        <p>${escapeHtml(link.description)}</p>
      </li>`,
    )
    .join('')

  const faqs = page.faqs?.length
    ? `<section aria-labelledby="seo-faq-heading" class="seo-prerender__section">
        <h2 id="seo-faq-heading">Frequently asked questions</h2>
        ${page.faqs
          .map(
            (faq) => `<details><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
          )
          .join('')}
      </section>`
    : ''

  const sections = (page.sections ?? []).map(section => `<section id="${escapeHtml(section.id)}" class="seo-prerender__section"><h2>${escapeHtml(section.title)}</h2>${section.paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('')}</section>`).join('')

  return `<div class="seo-prerender" data-seo-route="${escapeHtml(page.path)}">
    <main class="seo-prerender__content">
      <p class="seo-prerender__eyebrow">${escapeHtml(page.eyebrow)}</p>
      <h1>${escapeHtml(page.heading)}</h1>
      <p class="seo-prerender__intro">${escapeHtml(page.intro)}</p>${extras.tonight}${extras.nflTonight ?? ''}${extras.team ?? ''}${sections}
      <section aria-labelledby="seo-explore-heading" class="seo-prerender__section">
        <h2 id="seo-explore-heading">Explore ScoreHub</h2>
        <ul>${links}</ul>
      </section>
      ${faqs}${extras.snapshot}${extras.nfl ?? ''}
      <p class="seo-prerender__updated">Live data changes as competitions and connected providers update.</p>
    </main>
  </div>`
}

function renderPrerenderedDocument(
  template: string,
  page: SeoPageDefinition,
  siteUrl: string,
  snapshot: NbaSnapshot | null,
  teamSnapshots: TeamSnapshotMap = {},
  nflSnapshot: NflSnapshot | null = null,
) {
  const robots = page.indexable === false ? 'noindex, nofollow' : 'index, follow'
  const canonical = `${siteUrl}${page.path}`
  // League pages carry their competition's crest; everything else the site card.
  // `absoluteImageUrl` leaves the CDN-hosted crests alone — prefixing the origin
  // onto an `https://` image would produce `https://sitehttps://cdn/…`.
  const ogImage = absoluteImageUrl(page.ogImage || '/og-image.png', siteUrl)
  // A square crest centre-cropped into a 1.91:1 slot loses its edges, so the
  // card type follows the image's shape rather than being fixed.
  const twitterCard = page.ogImageShape === 'mark' ? 'summary' : 'summary_large_image'
  const canonicalUrl = `${siteUrl}${page.path}`
  const slate =
    page.path === '/nfl-scores' && nflSnapshot
      ? nflSlateStructuredData(nflSnapshotSlate(nflSnapshot), {
          canonicalUrl,
          name: nflSnapshot.weekLabel ? `NFL ${nflSnapshot.weekLabel} games` : 'NFL games',
        })
      : null

  const headTags = `
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeHtml(page.description)}" />
    <meta name="keywords" content="${escapeHtml(page.keywords)}" />
    <meta name="robots" content="${robots}" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <meta property="og:title" content="${escapeHtml(page.title)}" />
    <meta property="og:description" content="${escapeHtml(page.description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:site_name" content="ScoreHub" />
    <meta property="og:image" content="${escapeHtml(ogImage)}" />
    <meta name="twitter:card" content="${twitterCard}" />
    <meta name="twitter:title" content="${escapeHtml(page.title)}" />
    <meta name="twitter:description" content="${escapeHtml(page.description)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
    <script id="scorehub-seo-jsonld" type="application/ld+json">${escapeJsonForHtml(
      createSeoJsonLd(page, siteUrl, slate ? [slate] : []),
    )}</script>`

  const cleanTemplate = template
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|keywords|og:[^"']+|twitter:[^"']+)["'][^>]*\/?>(?:\s*)/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*\/?>(?:\s*)/gi, '')
    .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>(?:\s*)/gi, '')
    .replace(
      /<div id="root"><\/div>/,
      `<div id="root">${renderSeoFallback(page, siteUrl, renderSeoExtras(page, snapshot, teamSnapshots, nflSnapshot))}</div>`,
    )

  const routeTemplate = page.path === '/'
    ? cleanTemplate
    : cleanTemplate.replace(/<link\s+rel=["']preload["'][^>]*>/i, '')

  return routeTemplate.replace('</head>', `${headTags}\n  </head>`)
}

function seoPrerenderer(siteUrl: string) {
  return {
    name: 'seo-prerenderer',
    apply: 'build',
    async writeBundle() {
      const dist = path.resolve(__dirname, 'dist')
      const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')

      // Build-time snapshot for /nba-scores only (roadmap 3.3/3.5). It is
      // best-effort by design: a slow or unreachable ESPN feed removes the
      // snapshot blocks from the prerender and never fails the deploy.
      // `NBA_SNAPSHOT_ENDPOINT` exists so the build can be pointed at a local
      // fixture server when verifying the render path offline.
      let snapshot: NbaSnapshot | null = null
      if (process.env.NBA_SNAPSHOT_DISABLE !== '1') {
        try {
          snapshot = await fetchNbaSnapshot({
            endpoint: process.env.NBA_SNAPSHOT_ENDPOINT || undefined,
          })
        } catch (error) {
          console.warn('[seo-prerenderer] NBA snapshot skipped:', error)
        }
        if (!snapshot) {
          console.warn('[seo-prerenderer] NBA snapshot unavailable — prerender continues without it.')
        }
      }

      // Build-time club snapshots for /team/*. Without them every club page is
      // the same four link cards and one templated FAQ with a different club
      // name, which is what Search Console reports as "Crawled – currently not
      // indexed". Same best-effort contract as the NBA block above: a feed that
      // is down makes the page thinner, never the build red.
      let teamSnapshots: TeamSnapshotMap = {}
      if (process.env.TEAM_SNAPSHOT_DISABLE !== '1') {
        try {
          teamSnapshots = await fetchTeamSnapshots(ALL_CLUB_HUBS, {
            baseUrl: process.env.TEAM_SNAPSHOT_ENDPOINT || undefined,
          })
        } catch (error) {
          console.warn('[seo-prerenderer] club snapshots skipped:', error)
        }
        const clubs = Object.keys(teamSnapshots).length
        if (clubs === 0) {
          console.warn(
            '[seo-prerenderer] club snapshots unavailable — club pages prerender without results or headlines.',
          )
        } else {
          console.log(`[seo-prerenderer] club snapshots: ${clubs}/${ALL_CLUB_HUBS.length}`)
        }
      }

      // Build-time NFL snapshot for /nfl-scores. Same best-effort contract as
      // the two blocks above: no feed, no block, and never a red build.
      // `NFL_SNAPSHOT_ENDPOINT` points the build at scripts/nfl-snapshot-fixture.mjs
      // so the rendered path can be verified in a sandbox with no egress.
      let nflSnapshot: NflSnapshot | null = null
      if (process.env.NFL_SNAPSHOT_DISABLE !== '1') {
        try {
          nflSnapshot = await fetchNflSnapshot({
            endpoint: process.env.NFL_SNAPSHOT_ENDPOINT || undefined,
          })
        } catch (error) {
          console.warn('[seo-prerenderer] NFL snapshot skipped:', error)
        }
        if (!nflSnapshot) {
          console.warn(
            '[seo-prerenderer] NFL snapshot unavailable — /nfl-scores prerenders without the week slate.',
          )
        } else {
          console.log(
            `[seo-prerenderer] NFL snapshot: ${
              nflSnapshot.weekLabel ?? nflSnapshot.week ?? 'week'
            } · ${nflSnapshot.results.length} final(s) · ${nflSnapshot.schedule.length} fixture(s)`,
          )
        }
      }

      Object.values(SEO_PAGE_DEFINITIONS).forEach((page) => {
        const document = renderPrerenderedDocument(
          template,
          page,
          siteUrl,
          snapshot,
          teamSnapshots,
          nflSnapshot,
        )
        const output = page.path === '/' ? path.join(dist, 'index.html') : path.join(dist, page.path.slice(1), 'index.html')
        fs.mkdirSync(path.dirname(output), { recursive: true })
        fs.writeFileSync(output, document)
      })
    },
  }
}

// Vercel discovers root api/*.ts handlers in production. Vite mounts the
// same handlers locally so both the browser and the Arena preview use relative
// URLs; the SPA fallback must not swallow API errors as HTML.
function localApiRoutes() {
  return {
    name: 'local-api-routes',
    configureServer(server: import('vite').ViteDevServer) {
      const mount = (
        route: string,
        handler: (req: { method?: string; query?: Record<string, string> }, res: {
          status: (code: number) => any;
          setHeader: (name: string, value: string) => any;
          json: (body: any) => unknown;
        }) => Promise<unknown>,
      ) => server.middlewares.use(route, async (req, res, next) => {
        const requestUrl = new URL(req.url || '/', 'http://localhost')
        if (requestUrl.pathname !== '/') return next()
        const reply = {
          status(code: number) { res.statusCode = code; return reply },
          setHeader(name: string, value: string) { res.setHeader(name, value); return reply },
          json(body: unknown) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(body))
            return reply
          },
        }
        const query = Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams)
        await handler({ method: req.method, query }, reply)
      })
      mount('/api/highlights/latest', latestHighlights)
      mount('/api/matches/trending', trendingMatches)
      mount('/api/matches/basketball', basketballMatches)
      mount('/api/matches/scoreboard', scoreboard)
      mount('/api/matches/odds', oddsApi)
      mount('/api/leaders', leagueLeaders)
      mount('/api/espn', espnApi)
      // Vite's static middleware skips dot-directories, but RFC 8615 puts
      // discovery files like /.well-known/ai-catalog.json there. Serve
      // public/.well-known/* in dev for parity with production, where the
      // build copies the folder into dist and the filesystem wins over the
      // SPA rewrite.
      server.middlewares.use('/.well-known', (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\/+/, '')
        if (!/^[\w.-]+$/.test(name)) return next()
        const file = path.resolve(__dirname, 'public/.well-known', name)
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
        res.setHeader(
          'Content-Type',
          name.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
        )
        res.end(fs.readFileSync(file))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // VITE_SITE_URL optionally overrides the canonical domain used by
  // src/utils/siteUrl.ts — and therefore the sitemap, og:url and canonical
  // links. This plugin runs in Node, where import.meta.env is undefined, so
  // loadEnv is the only way to see the .env values at build time.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const siteUrl = (env.VITE_SITE_URL || SITE_URL).replace(/\/+$/, '')

  return {
    plugins: [
      localApiRoutes(),
      figmaAssetResolver(),
      sitemapGenerator(siteUrl),
      seoPrerenderer(siteUrl),
      // The React and Tailwind plugins are both required for Make, even if
      // Tailwind is not being actively used – do not remove them
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        // Alias @ to the src directory
        '@': path.resolve(__dirname, './src'),
      },
    },

    server: {
      // Bind all interfaces so the sandbox dev server is reachable through the
      // Arena live-preview proxy (Vite defaults to localhost, which is not).
      host: '0.0.0.0',
      // Allow the Arena live-preview host (and any other remote dev host)
      allowedHosts: true,
    },

    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            // Keep framework initialization together; stable vendor files can
            // remain cached when dashboard code changes. Do not raise the
            // warning limit to hide oversized application chunks.
            'vendor-framework': ['react', 'react-dom', 'react-router'],
            'vendor-supabase': ['@supabase/supabase-js'],
            'vendor-motion': ['motion'],
          },
        },
      },
    },

    // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
    assetsInclude: ['**/*.svg', '**/*.csv'],
  }
})
