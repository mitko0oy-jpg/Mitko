import { MARKETS, MARKET_SUFFIX, shopCountry } from "./countries.mts";

// National mobile ranges by market, excluding the dial code and trunk prefix.
// Reference: https://github.com/google/libphonenumber/blob/master/resources/PhoneNumberMetadata.xml
const MOBILE: Record<string, RegExp> = {
  BG: /^(?:8[789]\d{7}|98\d{7}|99[69]\d{6}|43[0789]\d{5})$/,
  SK: /^9(?:0[1-8]\d{6}|09[1-9]\d{5}|1[0124-9]\d{6}|4[0345789]\d{6}|5\d{7})$/,
  SI: /^(?:(?:[37][01]|4[013]|51|6[489])\d{6}|65(?:[178]\d|5[56]|6[01])\d{4})$/,
  HU: /^(?:[257]0|3[01])\d{7}$/,
  CZ: /^(?:60[1-8]\d{6}|70[2-5]\d{6}|7060\d{5}|719\d{6}|7[2379]\d{7})$/,
  HR: /^9(?:8\d{6}|0[1-9]\d{6}|[12589]\d{7}|7[0679]\d{6}|75(?:[01]\d|44|55|77|9[5679])\d{4})$/,
  RO: /^7(?:020\d{5}|0[013-9]\d{6}|1[0-3]\d{6}|[2-7]\d{7}|8[03-8]\d{6}|9[0-39]\d{6})$/,
  GR: /^(?:68[5789]\d{7}|69\d{8}|94\d{8})$/,
};

function market(cc: string): string {
  const code = String(cc || "").trim().toUpperCase();
  return Object.hasOwn(MOBILE, code) ? code : "";
}

/** SMS provider format, with the country code, digits only. Never change an explicit foreign prefix. */
export function smsDestination(phone: string, cc: string): string | null {
  const code = market(cc);
  const raw = String(phone ?? "").trim();
  if (!code || !/^\+?[\d ().\u00a0-]+$/.test(raw)) return null;
  const { dial } = MARKETS[code];
  const digits = raw.replace(/\D/g, "");
  const valid = (nsn: string) => MOBILE[code].test(nsn) ? dial + nsn : null;
  if (raw.startsWith("+") || digits.startsWith("00")) {
    const full = raw.startsWith("+") ? digits : digits.slice(2);
    return full.startsWith(dial) ? valid(full.slice(dial.length)) : null;
  }
  // Some shops store a full international number without "+".
  if (digits.startsWith(dial) && digits.length > 10) return valid(digits.slice(dial.length));
  const trunk = code === "HU" ? "06" : code === "GR" || code === "CZ" ? "" : "0";
  return valid(digits.startsWith(trunk) ? digits.slice(trunk.length) : digits);
}

/** Unlike display-language defaults, missing or conflicting routing data must block a send. */
export function orderMarket(o: any): string {
  if (!o) return "";
  const id = String(o.shop || "").toLowerCase();
  const domain = String(o.shop_domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  const region = String(o.shop_region || "").toLowerCase();
  const hints = new Set([
    shopCountry({ id }), shopCountry({ domain }), shopCountry({ label: o.shop_label }),
    shopCountry({ currency: o.currency }), region === "bg" ? "BG" : "",
    /^(?:edubel|zdravets|zdravec|beevenombg)$/.test(id) || /^(?:edubel|zdravets|zdravec|beevenombg)\.eu$/.test(domain) ? "BG" : "",
    domain === "vcelijed.eu" ? "SK" : "",
  ].filter(Boolean));
  let needsInternational = false;
  for (const field of [o.shop_country, o.country]) {
    const raw = String(field || "").trim();
    if (!raw) continue;
    // ConvertBuilder uses EL for Greece on orders from the GR shop.
    const hint = /^BGR$/i.test(raw) ? "BG" : /^EL$/i.test(raw) ? "GR" : /^[A-Za-z]{2}$/.test(raw) ? market(raw) : shopCountry({ label: raw });
    if (hint) hints.add(hint);
    else if (/^[A-Za-z]{2}$/.test(raw)) return "";
    else needsInternational = true;
  }
  if (hints.size !== 1) return "";
  const code = market([...hints][0]);
  if (!code || (region === "abroad" && code === "BG")) return "";
  if (needsInternational) {
    const full = smsDestination(o.phone, code);
    if (!full || full !== String(o.phone).replace(/\D/g, "").replace(/^00/, "")) return "";
  }
  return code;
}

// No links or customer-controlled free text. Keep the order identifier intact.
function storeLabel(o: any): string {
  const label = String(o.shop_label || "").trim().replace(MARKET_SUFFIX, "").trim();
  if (/^[\p{L}\p{N}][\p{L}\p{N} -]{0,35}$/u.test(label)) return label;
  const domain = String(o.shop_domain || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const stem = /^([a-z0-9][a-z0-9-]{0,29})\.(?:[a-z]{2,6}|convertbuilder\.com)\/?$/i.exec(domain)?.[1];
  return stem || "";
}

// Only fixed descriptions may appear on a lock screen. Never echo a title,
// variant, health claim, free-form note or link from an order.
const products = {
  gel: ["с гела с пчелна отрова", "Гелът с пчелна отрова е на път."],
  berberine: ["с бербериновите лепенки", "Лепенките с берберин са на път."],
  cards: ["с образователните карти", "Картите Ви са на път."],
  book: ["с „Литературни досиета“", "„Литературни досиета“ е на път."],
  spray: ["със спрея с пчелна отрова", "Спреят с пчелна отрова е на път."],
  cream: ["с крема с пчелна отрова", "Кремът с пчелна отрова е на път."],
  beePatches: ["с пластирите с пчелна отрова", "Пластирите с пчелна отрова са на път."],
  legGel: ["с гела за крака", "Гелът за крака е на път."],
  chestnut: ["с крема с конски кестен", "Кремът с конски кестен е на път."],
  patches: ["с лепенките", "Лепенките Ви са на път."],
  plasters: ["с пластирите", "Пластирите Ви са на път."],
  novel: ["с романа", "Романът Ви е на път."],
  printBook: ["с книгата", "Книгата Ви е на път."],
  otherCream: ["с крема", "Кремът Ви е на път."],
} as const;
type Product = keyof typeof products;

function itemProduct(name:string, linkCopy:boolean): Product | null {
  // A promotional title can mention a second product as a free gift.
  const n=name.toLowerCase().replace(/\s+/g," ").split(/\s*\+\s*подарък(?!\p{L})/u)[0].trim();
  if(/^пчелна отрова пакет 3\s*\+\s*2 бр\.?$/.test(n))return "gel";
  const bee=/bee[ -]?venom|пчелна отрова/.test(n);
  const gel=/(?:^|[^\p{L}])(?:гел[аът]*|gel)(?!\p{L})/u.test(n);
  const spray=/спре[йя]|spray/.test(n),cream=/крем|cream/.test(n);
  const patch=/лепенк|пластир|patch/.test(n);
  const cards=/карти(?!\p{L})/u.test(n), book=/литературни досиета/.test(n);
  const novel=linkCopy && (/(?:^|[^\p{L}])(?:роман(?:ът|а)?|селото,? в което никой не умира)(?!\p{L})/u.test(n) ||
    /^["„“]?седем дни["”“]?$/.test(n));
  const printBook=linkCopy && /(?:^|[^\p{L}])(?:книга(?:та)?|как да си куп(?:я|им) (?:кола|автомобил))(?!\p{L})/u.test(n);
  if([gel,spray,cream,patch,cards,book||novel||printBook].filter(Boolean).length!==1)return null;
  if(gel && /крака|вени/.test(n))return "legGel";
  if(gel && bee)return "gel";
  if(spray && bee)return "spray";
  if(cream && /конски ке?с[е]?тен/.test(n))return "chestnut";
  if(cream && bee)return "cream";
  if(cream && linkCopy)return "otherCream";
  if(cards && /образователни|литератур|български език|математика|нво|дзи|комплект карти/.test(n))return "cards";
  if(book)return "book";
  if(novel)return "novel";
  if(printBook)return "printBook";
  if(patch){
    if(/берберин/.test(n) && !/[,;]|по избор|контрол на апетита|енергия|фокус|стрес|nad\+|настроение|либидо/.test(n))return "berberine";
    if(bee && /пластир/.test(n))return "beePatches";
    if(/лепенк|уелнес/.test(n))return "patches";
    if(/пластир/.test(n))return "plasters";
  }
  return null;
}

function shippingProduct(items:unknown, linkCopy=false): Product | null {
  if(!Array.isArray(items))return null;
  let product:Product|null=null;
  for(const item of items){
    const name=String(item?.name||"").trim();
    if(item?.digital || item?.shippingRequired===false || (item?.qty!=null && Number(item.qty)<=0) ||
       (item?.total!=null && Number(item.total)<=0) || /^подарък(?!\p{L})|(?:\bpdf\b|дигитален формат)/iu.test(name))continue;
    const next=itemProduct(name,linkCopy);
    if(!next || (product && next!==product))return null;
    product=next;
  }
  return product;
}

// Match EDU BEL bundles by the paid decks, even when the word "карти"
// is missing. Never copy product titles or customer-entered text into an SMS.
type Cue = Product | "cardsBook" | "exam" | "gelCream" | "balm";
function dispatchProduct(o:any):Cue|null {
  if(!Array.isArray(o?.items))return null;
  const edu=/^edubel(?:bg)?$/i.test(o.shop||"") || /^(?:www\.)?edubel\.(bg|site)$/i.test(o.shop_domain||"") ||
    /^edu\s*bel(?:$|\s|\()/i.test(o.shop_label||"");
  const kinds=new Set<Cue>();
  for(const item of o.items){
    const n=String(item?.name||"").replace(/\s+/g," ").trim().toLowerCase();
    const sku=String(item?.sku||"").toLowerCase();
    if(item?.digital || item?.shippingRequired===false || (item?.qty!=null && Number(item.qty)<=0) ||
       (item?.total!=null && Number(item.total)<=0) || /^подарък(?!\p{L})|\bpdf\b|дигитален формат/u.test(n) ||
       (edu && ["90k_1_v1","200v-1-v1","pm-1-v2"].includes(sku)))continue;
    const decks=n.split(/\s*\+\s*/).every(t=>/^(?:\d+\s*[xх×]\s*)?(?:литература|български език|математика|бел)(?:\s*[xх×]\s*\d+)?$/u.test(t));
    if(edu && (decks || sku==="klbm-3-pre"))kinds.add("cards");
    else if(edu && /досиета/.test(n) && /карти/.test(n)){kinds.add("book");kinds.add("cards");}
    else if(edu && (sku==="pm-print-1" || /пробна матура.*книжен вариант/.test(n)))kinds.add("exam");
    else if(edu && /^ld-cb-spirala-(?:bump|ups)$/.test(sku))kinds.add("book");
    else if(/балсам.*ghk-cu/.test(n))kinds.add("balm");
    else if(/как да си купиш (?:кола|автомобил)/.test(n))kinds.add("printBook");
    else if(/^(?:bee\s?venom|пчелна отрова)\s+(?:2\s*\+\s*1|3\s*\+\s*2)(?:\s*бр\.?)?$/.test(n) && o.shop==="bg" && sku==="bv-gel")kinds.add("gel");
    else {
      const kind=itemProduct(n,true);
      if(!kind)return null;
      kinds.add(kind);
    }
  }
  if(kinds.size===1)return [...kinds][0];
  if(kinds.size===2 && kinds.has("cards") && kinds.has("book"))return "cardsBook";
  if(kinds.size===2 && kinds.has("gel") && kinds.has("cream"))return "gelCream";
  return null;
}

const linkLabels:Record<Cue,string[]> = {
  cards:["Картите пътуват. Проследете ги →","Картите пътуват. Проследете →"],
  cardsBook:["Картите и книгата пътуват →"],
  exam:["Пробната матура е на път →"],
  book:["„Литературни досиета“ пътува →"],
  gel:["Гелът с пчелна отрова пътува →"],
  berberine:["Бербериновите лепенки пътуват →","Лепенките с берберин пътуват →"],
  spray:["Спреят с пчелна отрова пътува →","Спреят BeeVenom е на път →"],
  cream:["Кремът с пчелна отрова пътува →","Кремът BeeVenom е на път →"],
  gelCream:["Гелът и кремът пътуват →"],
  beePatches:["Пластирите BeeVenom пътуват →"],
  legGel:["Гелът за крака е на път →"],
  chestnut:["Кремът с конски кестен пътува →","Кремът с кестен пътува →"],
  patches:["Лепенките Ви са на път →"],
  plasters:["Пластирите Ви са на път →"],
  novel:["Романът пътува към вас →"],
  printBook:["Книгата пътува към вас →"],
  otherCream:["Кремът пътува към вас →"],
  balm:["Балсамът пътува към вас →"],
};

function orderRef(o:any){
  const n=String(o?.order_no??"").trim().replace(/^#/,"");
  return /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9-]{0,39}$/.test(n) ? "№"+n : "";
}

// Stores without a verified handler receive the carrier and tracking number.
// Never give a shopper a different store's domain or an internal OrderDesk URL.
export function bgNumberText(o:any,style="product"){
  const ref=orderRef(o);
  if(!ref || !/^\d{6,24}$/.test(o.tracking_no) || !["speedy","econt"].includes(o.courier))return "";
  const suffix=" "+(o.courier==="speedy"?"Спиди":"Еконт")+" №"+o.tracking_no+".";
  const cue=style==="product"?dispatchProduct(o):null;
  const book=/^bookpeek(?: |$)/i.test(o.shop_label||"");
  const brand=book?"BookPeek":storeLabel(o);
  const title=cue ? linkLabels[cue][0].replace(/ →$/,".") : "";
  const label=[title,brand && brand+" "+ref+" е на път.","Поръчка "+ref+" е на път.",brand && brand+" изпрати пратката Ви."].find(x=>x && x.length+suffix.length<=67);
  return label ? label+suffix : "";
}

function confirmedCod(o:any,waybill:string){
  const amount=Number(o.waybill?.cod ?? o.waybill_cod);
  const hasCod=!o.paid && o.tracking_source==="own" && (o.currency||"EUR")==="EUR" &&
    /^\d{6,24}$/.test(waybill) && String(o.waybill?.number ?? o.waybill_no)===waybill &&
    Number.isFinite(amount) && amount>0 && amount<=5000;
  return hasCod ? `НП ${amount.toFixed(2).replace(".",",")} €.` : "";
}

/** A fixed store host, an intact token, one Mobica part. */
export function bgLinkText(o:any,link:string,style="product"):string {
  const match=typeof link==="string" && /^https:\/\/(edubel\.bg|zdravets\.eu|beevenombg\.eu)\/#t[A-Za-z0-9]{12}$/.exec(link);
  if(!o || !match)return "";
  const room=67-1-link.length;
  const brand=match[1]==="edubel.bg"?"EDU BEL":match[1]==="zdravets.eu"?"Здравец":"BeeVenom";
  const ref=orderRef(o);
  const product=style==="product"?dispatchProduct(o):null;
  const options=product?[...linkLabels[product]]:[];
  if(style==="cod"){
    const cod=confirmedCod(o,String(o.tracking_no??"").trim());
    if(cod)options.push(brand+" "+ref+". "+cod+" →",ref+" "+cod+" →",brand+" "+cod+" →");
  }
  if(ref) {
    if(style!=="brief")options.push("Поръчка "+ref+" от "+brand+" пътува →",brand+" "+ref+" е на път →");
    options.push(brand+" "+ref+" →","Поръчка "+ref+" →");
  }
  options.push(brand+" изпрати поръчката Ви →",brand+" – проследяване →");
  const label=options.find(t=>t.length<=room);
  return label ? label+" "+link : "";
}

// Keep the tracking number intact and shorten the wording before dropping
// the order number. Omit COD unless it belongs to this exact active waybill.
export function bgShippingText(o:any, style="standard", limit=70){
  const store=storeLabel(o);
  const number=String(o.order_no ?? "").trim().replace(/^#/,"");
  const waybill=String(o.tracking_no ?? "").trim();
  const courier=o.courier==="speedy"?"Спиди":o.courier==="econt"?"Еконт":"";
  if(!store||!courier||!/^\d{6,24}$/.test(waybill)||!/^(?=.*\d)[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/.test(number))return "";
  const transit=courier==="Спиди"?"със Спиди":"с Еконт";
  const product=style==="product"?shippingProduct(o.items):null;
  if(product){
    const [phrase,compact]=products[product];
    const suffix=" "+courier+" №"+waybill+".";
    const full="Поръчката Ви "+phrase+" е на път.";
    if(full.length+suffix.length<=limit)return full+suffix;
    if(compact.length+suffix.length<=limit)return compact+suffix;
  }
  const value=style==="cod"?confirmedCod(o,waybill):"";
  const cod=value?" "+value:"";
  const short=`${store}. Изпратихме поръчка №${number}. ${courier} №${waybill}.`;
  return [
    ...(cod?[`${store}. Пратката Ви е на път. ${courier} №${waybill}.${cod}`,
              `${store}. На път ${transit} №${waybill}.${cod}`]:[]),
    ...(style==="brief"?[]:[`${store}. Поръчка №${number} е на път ${transit}. Пратка №${waybill}.`]),
    short,`${store}. Пратката Ви е на път. ${courier} №${waybill}.`,
    `${store}. На път ${transit}. №${waybill}.`
  ].find(t=>t.length<=limit)||"";
}

/** Ready-to-send order notifications. Missing identifying data means no template. */
export function serviceTexts(o: any, cc: string): Record<string, string> {
  const code = market(cc);
  if (!o || !code) return {};
  const shop = storeLabel(o);
  const id = String(o.order_no ?? "").trim().replace(/^#/, "");
  if (!shop || !/^(?=.*\d)[A-Za-z0-9][A-Za-z0-9-]{0,39}$/.test(id)) return {};
  const ref = "#" + id;
  const lines: Record<string, string[]> = {
    BG: [`Приехме поръчка ${ref}.`, `Изпратихме поръчка ${ref}.`, `Поръчка ${ref} е готова за получаване.`, "Пратка"],
    SK: [`Prijali sme objednávku ${ref}.`, `Odoslali sme objednávku ${ref}.`, `Objednávka ${ref} je pripravená na vyzdvihnutie.`, "Zásielka"],
    SI: [`Prejeli smo naročilo ${ref}.`, `Poslali smo naročilo ${ref}.`, `Naročilo ${ref} je pripravljeno za prevzem.`, "Pošiljka"],
    HU: [`Megkaptuk rendelését (${ref}).`, `Feladtuk rendelését (${ref}).`, `Rendelése (${ref}) átvehető.`, "Csomagszám"],
    CZ: [`Přijali jsme objednávku ${ref}.`, `Odeslali jsme objednávku ${ref}.`, `Objednávka ${ref} je připravena k vyzvednutí.`, "Zásilka"],
    HR: [`Primili smo narudžbu ${ref}.`, `Poslali smo narudžbu ${ref}.`, `Narudžba ${ref} je spremna za preuzimanje.`, "Pošiljka"],
    RO: [`Am primit comanda ${ref}.`, `Am expediat comanda ${ref}.`, `Comanda ${ref} poate fi ridicată.`, "AWB"],
    GR: [`Λάβαμε την παραγγελία ${ref}.`, `Στείλαμε την παραγγελία ${ref}.`, `Η παραγγελία ${ref} είναι έτοιμη για παραλαβή.`, "Αποστολή"],
  };
  const [confirm, shipped, office, trackingLabel] = lines[code];
  const tracking = String(o.tracking_no || "").trim();
  const info = /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9-]{0,31}$/.test(tracking) ? ` ${trackingLabel} ${tracking}.` : "";
  const prefix = shop + ". ";
  const tracked = prefix + shipped + info;
  const local=code==="BG"?bgShippingText(o,o.shipStyle,o.shipLimit??70):"";
  return { confirm: prefix + confirm, shipped: local || (tracked.length <= 70 ? tracked : prefix + shipped), office: prefix + office };
}
