/** Translate this client's URL candidates into the app's validated server proxy. */
export function proxyUrl(candidate) {
 const text=String(candidate);
 const match=/^(https:\/\/(site\.api\.espn\.com|site\.web\.api\.espn\.com)|\/espn-web|\/espn)\/apis\/(.+)$/.exec(text);
 if(!match)return candidate;
 let [path,query='']=match[3].split('?');
 const leaders = /^common\/v3\/sports\/.+\/leaders$/.test(path);
 if(leaders)path=path.replace('common/v3/', 'site/v3/');
 const params=new URLSearchParams(query);
 params.set('path',path);
 if(!leaders && (match[1]==='/espn-web'||match[2]==='site.web.api.espn.com'))params.set('host','web');
 return `/api/espn?${params}`;
}
