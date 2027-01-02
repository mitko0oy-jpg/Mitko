// Public headlines on demand. No draft text, ad or sales data leaves the site.
import {HttpError} from "./http.mts";
const clean=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<[^>]*>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'“').trim();
export function parseFeed(xml:string,now:Date){
  const list:{url:string;title:string;when:string}[]=[];
  for(const [,item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
    const read=(k:string)=>clean(item.match(new RegExp("<"+k+">([\\s\\S]*?)</"+k+">"))?.[1]||"");
    const time=Date.parse(read("pubDate")),title=read("title").slice(0,200),url=read("link");
    if(!title||!Number.isFinite(time)||time>now.getTime()||time<now.getTime()-30*86400000)continue;
    if(!/^https:\/\/news\.google\.com\/rss\/articles\/[\w-]+(?:\?[\w=&%-]+)?$/.test(url))continue;
    if(!list.some(x=>x.url===url||x.title===title))list.push({url,title,when:new Date(time).toISOString()});
    if(list.length===5)break;
  }
  return list;
}
export async function headlines(term:string,now:Date){
  try{
    const url=new URL("https://news.google.com/rss/search");
    url.search=new URLSearchParams({q:term+" when:30d",hl:"bg",gl:"BG",ceid:"BG:bg"}).toString();
    const res=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(4500)});
    if(!res.ok||!res.body)throw Error();
    const reader=res.body.getReader(),decoder=new TextDecoder();
    let xml="",size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>900000){await reader.cancel();throw Error()}
      xml+=decoder.decode(value,{stream:true});
    }
    if(!xml.includes("<rss"))throw Error();
    return {list:parseFeed(xml,now)};
  }catch{throw new HttpError(503,"news","В момента няма достъп до новините. Потърси през линка или добави свой източник.")}
}
