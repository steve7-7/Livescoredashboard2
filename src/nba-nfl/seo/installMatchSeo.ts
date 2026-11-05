import {matchHead,type MatchSeo} from './matchSeo';
/** Own only match heads; restore the prior head on leaving this route. */
export function installMatchSeo(seo:MatchSeo){
 const selector='title,meta[name="description"],meta[name="robots"],meta[name="keywords"],meta[property^="og:"],meta[name^="twitter:"],link[rel="canonical"],script#scorehub-seo-jsonld';
 const previous=Array.from(document.head.querySelectorAll(selector)).map(node=>node.cloneNode(true));
 document.head.querySelectorAll(selector).forEach(node=>node.remove());
 const template=document.createElement('template');template.innerHTML=matchHead(seo);
 const inserted=Array.from(template.content.childNodes);
 document.head.append(template.content);
 return ()=>{inserted.forEach(node=>node.parentNode?.removeChild(node));previous.forEach(node=>document.head.appendChild(node));};
}
