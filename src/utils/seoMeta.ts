interface SEOMeta {
  title: string;
  description: string;
  keywords?: string;
  ogImage?: string;
  ogType?: string;
  canonicalUrl?: string;
  twitterCard?: string;
}

import { SITE_URL } from './siteUrl';

const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;
const SITE_NAME = 'ScoreHub';
const DOMAIN = SITE_URL;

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
    title: 'Premium Daily Pass - ScoreHub',
    description:
      'Unlock unlimited predictions for KSh 100 per day: live API-powered picks, advanced market filters, expert rationale, and priority alerts.',
    keywords: 'premium, daily pass, expert picks, predictions, KSh 100, betting alerts',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/premium`,
    twitterCard: 'summary_large_image',
  },
  results: {
    title: 'Recent Sports Results - Match Results & Picks | ScoreHub',
    description: 'Review recent sports results, completed matches, and prediction picks across major leagues.',
    keywords: 'sports results, match results, completed matches, sports picks',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/results`,
    twitterCard: 'summary_large_image',
  },
  sureBets: {
    title: 'Sure Bets & Sports Picks - ScoreHub',
    description: 'Explore curated sports picks and high-confidence match insights from ScoreHub.',
    keywords: 'sure bets, sports picks, match insights, betting tips',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/sure-bets`,
    twitterCard: 'summary_large_image',
  },
  streams: {
    title: 'Live Streams - Watch Matches Live | ScoreHub',
    description:
      'Watch live football streams in real time. Follow ongoing matches with in-app stream viewing and live stats.',
    keywords: 'live streams, watch sports live, live football streams, match streams',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/streams`,
    twitterCard: 'summary_large_image',
  },
  matches: {
    title: 'Match Center - Live Scores, Streams, Standings & Highlights | ScoreHub',
    description:
      'The complete match center: live, upcoming and finished matches with streams, highlights, predictions and league standings.',
    keywords: 'match center, live scores, standings, highlights, match streams',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/matches`,
    twitterCard: 'summary_large_image',
  },
  settings: {
    title: 'Account Settings - ScoreHub',
    description: 'Manage your ScoreHub account preferences and notification settings.',
    keywords: 'account settings, profile, notifications, ScoreHub',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/settings`,
    twitterCard: 'summary_large_image',
  },
  subscription: {
    title: 'Subscription Management - ScoreHub',
    description: 'Manage your ScoreHub subscription and premium sports features.',
    keywords: 'subscription management, ScoreHub premium, account billing',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/subscription`,
    twitterCard: 'summary_large_image',
  },
  webhook: {
    title: 'Webhook Simulator - ScoreHub',
    description: 'Test sports data webhook events and review live integration updates in ScoreHub.',
    keywords: 'webhook simulator, sports data integration, API testing',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/webhook`,
    twitterCard: 'summary_large_image',
  },
  about: {
    title: 'About ScoreHub - Live Sports Scores & Insights',
    description: 'Learn more about ScoreHub and our mission to make live sports information easier to follow.',
    keywords: 'about ScoreHub, live sports platform, sports scores',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/about`,
    twitterCard: 'summary_large_image',
  },
  careers: {
    title: 'Careers at ScoreHub',
    description: 'Explore career opportunities and join the team building better live sports experiences.',
    keywords: 'ScoreHub careers, sports technology jobs, open roles',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/careers`,
    twitterCard: 'summary_large_image',
  },
  press: {
    title: 'ScoreHub Press & Media',
    description: 'Find ScoreHub press resources, company news, and media information.',
    keywords: 'ScoreHub press, sports media, company news',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/press`,
    twitterCard: 'summary_large_image',
  },
  contact: {
    title: 'Contact ScoreHub',
    description: 'Get in touch with the ScoreHub team for support, partnerships, and general enquiries.',
    keywords: 'contact ScoreHub, sports support, partnerships',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/contact`,
    twitterCard: 'summary_large_image',
  },
  advertise: {
    title: 'Advertise with ScoreHub',
    description: 'Reach sports fans with advertising opportunities across the ScoreHub platform.',
    keywords: 'advertise on ScoreHub, sports advertising, digital sports audience',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/advertise`,
    twitterCard: 'summary_large_image',
  },
  partners: {
    title: 'ScoreHub Partners',
    description: 'Discover partnership opportunities with ScoreHub for sports, media, and technology brands.',
    keywords: 'ScoreHub partners, sports partnerships, technology partners',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/partners`,
    twitterCard: 'summary_large_image',
  },
  help: {
    title: 'Help Center - ScoreHub',
    description: 'Find answers and support for using ScoreHub live scores, predictions, and account features.',
    keywords: 'ScoreHub help, sports scores support, account help',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/help`,
    twitterCard: 'summary_large_image',
  },
  terms: {
    title: 'Terms of Service - ScoreHub',
    description: 'Read the terms and conditions governing use of the ScoreHub platform.',
    keywords: 'ScoreHub terms of service, platform terms',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/terms`,
    twitterCard: 'summary_large_image',
  },
  privacy: {
    title: 'Privacy Policy - ScoreHub',
    description: 'Read how ScoreHub collects, uses, and protects information on the platform.',
    keywords: 'ScoreHub privacy policy, data protection, privacy',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/privacy`,
    twitterCard: 'summary_large_image',
  },
  cookies: {
    title: 'Cookie Policy - ScoreHub',
    description: 'Learn how ScoreHub uses cookies and similar technologies across the platform.',
    keywords: 'ScoreHub cookie policy, cookies, tracking technologies',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/cookies`,
    twitterCard: 'summary_large_image',
  },
  accessibility: {
    title: 'Accessibility Statement - ScoreHub',
    description: 'Learn about ScoreHub accessibility efforts and how to request assistance.',
    keywords: 'ScoreHub accessibility, accessible sports platform',
    ogType: 'website',
    canonicalUrl: `${DOMAIN}/accessibility`,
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
  updateProperty('og:site_name', SITE_NAME);
  if (meta.ogType) updateProperty('og:type', meta.ogType);
  if (meta.canonicalUrl) updateProperty('og:url', meta.canonicalUrl);

  // Twitter
  if (meta.twitterCard) updateMeta('twitter:card', meta.twitterCard);
  updateMeta('twitter:title', meta.title);
  updateMeta('twitter:description', meta.description);
  updateMeta('twitter:image', meta.ogImage || DEFAULT_OG_IMAGE);
  if (meta.canonicalUrl) updateMeta('twitter:url', meta.canonicalUrl);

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
