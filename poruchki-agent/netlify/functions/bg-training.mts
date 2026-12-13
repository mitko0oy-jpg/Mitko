import {openStore,getSettings} from "../../lib/store.mjs";
import {nightTick} from "../../lib/night.mjs";
import {sendTelegram} from "../../lib/telegram.mjs";

// UTC slots cover EET and EEST. nightTick filters by Europe/Sofia.
export const config={schedule:"30,35,40,45,50,55 18,19 * * *"};
export default async ()=>{
  const store=openStore();
  const env=(name:string)=>Netlify.env.get(name);
  const notify=async(text:string)=>{
    const chatId=env("TELEGRAM_CHAT_ID")||(await getSettings(store)).telegramChatId;
    const token=env("TELEGRAM_BOT_TOKEN");
    if(!token||!/^\d+$/.test(String(chatId)))return false;
    return sendTelegram({token,chatId,text});
  };
  try{console.log("BG training",await nightTick({store,env,notify}))}
  catch{console.error("BG training phase failed")}
};
