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

// Keep the tracking number intact and shorten the wording before dropping
// the order number. Omit COD unless it belongs to this exact active waybill.
export function bgShippingText(o:any, style="standard"){
  const store=storeLabel(o);
  const number=String(o.order_no ?? "").trim().replace(/^#/,"");
  const waybill=String(o.tracking_no ?? "").trim();
  const courier=o.courier==="speedy"?"Спиди":o.courier==="econt"?"Еконт":"";
  if(!store||!courier||!/^\d{6,24}$/.test(waybill)||!/^(?=.*\d)[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/.test(number))return "";
  const transit=courier==="Спиди"?"със Спиди":"с Еконт";
  const amount=Number(o.waybill?.cod ?? o.waybill_cod);
  const hasCod=!o.paid && o.tracking_source==="own" && (o.currency||"EUR")==="EUR" &&
    String(o.waybill?.number ?? o.waybill_no)===waybill && Number.isFinite(amount) && amount>0 && amount<=5000;
  const cod=hasCod && style==="cod" ? ` НП ${amount.toFixed(2).replace(".",",")} €.`:"";
  const short=`${store}. Изпратихме поръчка №${number}. ${courier} №${waybill}.`;
  return [
    ...(cod?[`${store}. Пратката Ви е на път. ${courier} №${waybill}.${cod}`,
              `${store}. На път ${transit} №${waybill}.${cod}`]:[]),
    ...(style==="brief"?[]:[`${store}. Поръчка №${number} е на път ${transit}. Пратка №${waybill}.`]),
    short,`${store}. Пратката Ви е на път. ${courier} №${waybill}.`,
    `${store}. На път ${transit}. №${waybill}.`
  ].find(t=>t.length<=70)||"";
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
  const local=code==="BG"?bgShippingText(o,o.shipStyle):"";
  return { confirm: prefix + confirm, shipped: local || (tracked.length <= 70 ? tracked : prefix + shipped), office: prefix + office };
}
