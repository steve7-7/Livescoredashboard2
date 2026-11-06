import {Link} from 'react-router';
import {NewsArticleCard} from './NewsArticleCard';
import {useSportNews} from './useSportNews';
import {articleSportKey,ESPN_NEWS_LEAGUES_BY_SPORT} from '@/app/services/espnNews';

/** Same ESPN news pipeline and reader cards as the sports news page. */
export function SportCenterNews({sport}:{sport:'basketball'|'nfl'}){
 const key=sport==='nfl'?'football':'basketball';
 const label=sport==='nfl'?'NFL':'Basketball';
 const {articles,source,loading,refresh}=useSportNews(key);
 const visible=source==='loading'?[]:articles.filter(article=>{
  const tagged=articleSportKey(article);
  return tagged?tagged===key:ESPN_NEWS_LEAGUES_BY_SPORT[key].some(feed=>article.leagueCode===feed.code||article.league===feed.label||article.category===feed.label);
 }).slice(0,6);
 return <section aria-label={`${label} news`} className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <h2 className="text-2xl font-semibold text-foreground"><span aria-hidden="true">📰 </span>{label} news</h2>
   <span role="status" className="text-sm text-muted-foreground">{loading?'Updating news…':source==='espn-live'?'ESPN headlines':'Demonstration news · live feed unavailable'}</span>
   <button type="button" onClick={()=>void refresh()} disabled={loading} className="rounded-lg border border-border px-3 py-1.5 text-sm text-foreground disabled:opacity-50">Refresh news</button>
  </div>
  {visible.length?<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map(article=><NewsArticleCard key={article.id} article={article}/>)}</div>:<p className="text-sm text-muted-foreground">{loading?`Loading ${label} headlines…`:`No ${label} headlines are available right now.`}</p>}
  <Link to="/sports-news" className="text-sm font-semibold text-accent hover:underline">More sports news →</Link>
 </section>;
}
