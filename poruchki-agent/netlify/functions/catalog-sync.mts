import {openStore} from "../../lib/store.mjs";
import {telegramNotify} from "../../lib/config.mjs";
import {syncSite} from "../../lib/catalog-sync.mjs";
export const config={schedule:"*/15 * * * *"};
export default async()=>{
  const store=openStore();
  console.log("Published catalogs",await Promise.all(["z","e"].map(k=>syncSite(store,k,telegramNotify(store)))));
};
