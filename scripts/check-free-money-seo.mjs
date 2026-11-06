import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync('dist/free-money/index.html','utf8');
const sitemap=fs.readFileSync('dist/sitemap.xml','utf8');
const canonical=html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
assert(canonical?.endsWith('/free-money'),'Free Money canonical missing');
assert(html.includes('content="index, follow"'),'Free Money index directive missing');
assert(sitemap.includes(`<loc>${canonical}</loc>`),'Free Money sitemap entry missing');
for(const section of ['What “Free Money” really means','KSh examples: see what repeated purchases could record','USD examples, rounding and keeping currencies separate','Pending, paid and reversed: know the difference before expecting cash'])assert(html.includes(section),`Prerender missing: ${section}`);
const visible=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
assert(visible.split(' ').length>1500,'Long-form guide missing from crawler HTML');
assert(html.includes('FAQPage'),'FAQ structured data missing');
assert(html.includes('Cash withdrawals and automatic payouts are not available yet'),'Payout limitation missing');
assert(/property="og:title"/.test(html)&&/name="twitter:card"/.test(html),'Social tags missing');
console.log(`✓ Free Money SEO: canonical, index directive, sitemap, social tags, FAQ schema and ${visible.split(' ').length} prerendered words.`);

const footer=fs.readFileSync('src/app/components/sports/Footer.tsx','utf8');
const paths=[...new Set([...footer.matchAll(/(?:href:\s*|:\s*|to=\{)['"](\/[^'"\s]+)['"]/g)].map(match=>match[1]))].sort();
const aliases=new Set(['/basketball-center','/nfl-center']);
for(const path of paths){
 if(aliases.has(path)){
  assert(!sitemap.includes(`<loc>${new URL(path,canonical).href}</loc>`),'Duplicate hub alias should not enter sitemap');
  console.log(`${path}: intentional noindex alias; excluded from sitemap`);continue;
 }
 const filename=`dist${path}/index.html`;
 assert(fs.existsSync(filename),`Missing footer destination prerender: ${path}`);
 const page=fs.readFileSync(filename,'utf8');
 const target=new URL(path,canonical).href;
 assert(page.includes(`<link rel="canonical" href="${target}"`),`Wrong canonical: ${path}`);
 assert(!/<meta name="robots" content="[^"]*noindex/i.test(page),`Unexpected noindex: ${path}`);
 assert(sitemap.includes(`<loc>${target}</loc>`),`Missing sitemap URL: ${path}`);
 console.log(`${path}: indexable, self-canonical, sitemap included`);
}
console.log('Build-time checks only: production deployment, search-engine crawling and actual indexing are not verified.');
