// Team news selection: pull the stories that belong to one club out of the
// shared news feeds.
//
// Live ESPN articles carry `teamTags` (categories with type "team") — the
// exact source of truth. Seed/demo articles have no tags, so we fall back to
// word-boundary keyword matching on title + excerpt. The keyword fallback is
// scoped to soccer stories: "Spurs" in a basketball story is San Antonio, not
// Tottenham, and must never land on a club page.

import type { NewsArticle } from '@/app/data/sportsData';
import { articleSportKey } from '@/app/services/espnNews';
import type { TeamHub } from '@/app/data/teamHubs';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Word-boundary, case-insensitive phrase test ("man utd" ≠ "man utdroid"). */
export function containsPhrase(text: string, phrase: string): boolean {
  return new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i').test(text);
}

/** Only soccer or sport-unknown stories may match by keyword. */
function keywordEligible(article: NewsArticle): boolean {
  const key = articleSportKey(article);
  return key === null || key === 'soccer';
}

function matchesKeywords(article: NewsArticle, hub: TeamHub): boolean {
  if (!keywordEligible(article)) return false;
  const text = `${article.title ?? ''} ${article.excerpt ?? ''}`;
  return hub.keywords.some((phrase) => containsPhrase(text, phrase));
}

/** Does this story carry the club's provider tag? */
export function hasTeamTag(article: NewsArticle, hub: TeamHub): boolean {
  return (article.teamTags ?? []).some((tag) => tag.id === hub.espnTeamId);
}

/**
 * Stories for one club, newest first. Tag matches win; keyword matching
 * covers untagged (seed) articles in soccer context. Order is preserved —
 * feeds arrive sorted by publish time.
 */
export function articlesForTeam(articles: NewsArticle[], hub: TeamHub): NewsArticle[] {
  return articles.filter((article) => hasTeamTag(article, hub) || matchesKeywords(article, hub));
}

/** Hubs other than `slug` — the "more club pages" strip at the bottom. */
export function otherTeamHubs(slug: string, hubs: TeamHub[]): TeamHub[] {
  return hubs.filter((hub) => hub.slug !== slug);
}
