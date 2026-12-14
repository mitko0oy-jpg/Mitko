import {createHash} from "node:crypto";

export const planNames = ["Още не съм решил", "Старт", "Растеж", "Бизнес", "Макс"];
export const shopBands = ["", "Подготвям първия си магазин", "1", "2–3", "4–5", "6–10", "11+"];
const sources = ["header","hero","plans","story","end","login","direct","legacy"];
export const digest = (s:string) => createHash("sha256").update(s).digest("hex");

export function parseInterest(input:any) {
  const name=typeof input?.name==="string" ? input.name.trim().replace(/ +/g," ") : "";
  const email=typeof input?.email==="string" ? input.email.trim().toLowerCase() : "";
  const plan=input?.plan??0, shops=input?.shops??0;
  if(name.length<2 || name.length>80 || !/\p{L}/u.test(name) || /[\u0000-\u001f<>]/.test(name))
    return {error:"Въведи име от 2 до 80 знака."} as const;
  if(email.length>200 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(email) ||
      email.startsWith(".") || email.includes("..") || email.includes(".@"))
    return {error:"Провери имейл адреса си."} as const;
  if(!Number.isInteger(plan) || !planNames[plan] || !Number.isInteger(shops) || shops<0 || shops>=shopBands.length)
    return {error:"Провери избрания план и броя магазини."} as const;
  if(input?.notify!==true) return {error:"Потвърди, че искаш да ти пишем, когато OrderDesk е готов."} as const;
  const shopCount=input?.shopCount??null;
  if(shopCount!==null&&(!Number.isSafeInteger(shopCount)||shopCount<0))
    return {error:"Въведи цял брой магазини, без отрицателни стойности."} as const;
  const band=shopCount==null?shops:shopCount===0?1:shopCount===1?2:shopCount<=3?3:shopCount<=5?4:shopCount<=10?5:6;
  const source=sources.includes(input.source) ? input.source : "direct";
  return {key:"platform:interest:v1:"+digest(email),data:{name,email,plan,shops:band,shopCount,source,notice:"launch-offer-v1"}} as const;
}
