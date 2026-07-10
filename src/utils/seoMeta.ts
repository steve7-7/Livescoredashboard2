interface SEOMeta {
  title: string;
  description: string;
  keywords?: string;
  ogImage?: string;
  ogType?: string;
  canonicalUrl?: string;
  twitterCard?: string;
}

const DEFAULT_OG_IMAGE = 'https://livescoresgames.netlify.app/og-image.png';
const SITE_NAME = 'ScoreHub';
const DOMAIN = 'https://livescoresgames.netlify.app';

export const seoMetaData: Record<string, SEOMeta> = {
  home: {
    title: 'ScoreHub - Live Sports Scores, Highlights & Standings | NFL, NBA, Soccer, MLB',
    description:
      'Get instant live scores, match highlights, league standings, and real-time updates for all major sports leagues worldwide.',
    keywords: 'live scores, sports scores, NFL, NBA, soccer, baseball, tennis, Premier League, La Liga, Bundesliga',
    ogType: 'website',
    canonicalUrl: DOMAIN,
    twitterCard: 'summary_large_image',
  },
  liveScores: {
    title: 'Live Scores - Real-time Sports Updates | ScoreHub',
    description:
      'Follow live match scores across NFL, NBA, Premier League, MLB, and tennis. Get instant updates and detailed statistics.',
    keywords: 'live scores, match updates, sports scores, real-time, leagues',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/live-scores`,
    twitterCard: 'summary_large_image',
  },
  predictions: {
    title: 'Sports Predictions & Analysis - Expert Picks | ScoreHub',
    description:
      'Get accurate sports predictions, expert picks, and detailed analysis for upcoming matches across all major leagues.',
    keywords: 'predictions, sports predictions, expert picks, match analysis, odds',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/predictions`,
    twitterCard: 'summary_large_image',
  },
  leaderboard: {
    title: 'Prediction Leaderboard - Top Predictors | ScoreHub',
    description: 'View the global leaderboard of top sports predictors. Track accuracy stats and performance rankings.',
    keywords: 'leaderboard, rankings, predictions accuracy, top predictors',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/leaderboard`,
    twitterCard: 'summary_large_image',
  },
  premium: {
    title: 'Premium Membership - ScoreHub Pro & Basic Tiers',
    description:
      'Unlock premium features: expert picks, advanced filters, detailed stats, and ad-free experience. Choose Basic ($4.99/mo) or Pro ($9.99/mo).',
    keywords: 'premium, subscription, expert picks, advanced filters, betting alerts',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/premium`,
    twitterCard: 'summary_large_image',
  },
};

export function setPageMeta(pageKey: keyof typeof seoMetaData) {
  const meta = seoMetaData[pageKey] || seoMetaData.home;

  // Set title
  document.title = meta.title;

  // Set or update meta tags
  const updateMeta = (name: string, content: string) => {
    let element = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement;
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute('name', name);
      document.head.appendChild(element);
    }
    element.content = content;
  };

  const updateProperty = (property: string, content: string) => {
    let element = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement;
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute('property', property);
      document.head.appendChild(element);
    }
    element.content = content;
  };

  updateMeta('description', meta.description);
  if (meta.keywords) updateMeta('keywords', meta.keywords);

  // Open Graph
  updateProperty('og:title', meta.title);
  updateProperty('og:description', meta.description);
  updateProperty('og:image', meta.ogImage || DEFAULT_OG_IMAGE);
  if (meta.ogType) updateProperty('og:type', meta.ogType);
  if (meta.canonicalUrl) updateProperty('og:url', meta.canonicalUrl);

  // Twitter
  if (meta.twitterCard) updateMeta('twitter:card', meta.twitterCard);
  updateMeta('twitter:title', meta.title);
  updateMeta('twitter:description', meta.description);
  updateMeta('twitter:image', meta.ogImage || DEFAULT_OG_IMAGE);

  // Canonical URL
  if (meta.canonicalUrl) {
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = meta.canonicalUrl;
  }
}

export default seoMetaData;
