// Match only the current creative in this ad, account and company.
import {createHash} from "node:crypto";
import {cKey} from "./tenant.mts";

export type Info={creative_id?:string;image_hash?:string;video?:boolean;cards?:number;variants?:number};
export function visualKey(account:string,ad:string,info:Info){
  const identity=JSON.stringify([account,ad,info.creative_id,!!info.video,info.image_hash||""]);
  return cKey("visual-review-v1:"+createHash("sha256").update(identity).digest("hex"));
}
