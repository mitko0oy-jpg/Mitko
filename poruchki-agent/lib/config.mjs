// Wire the engine to the real services, from environment variables.
import { BG_HOURS,inCallingHours } from "./format.mjs";
import { openStore, getSettings } from "./store.mjs";
import { startCall, ringSeconds, conversationState } from "./elevenlabs.mjs";
import { sendTelegram } from "./telegram.mjs";
import { deskNotify } from "./desk-inbox.mjs";
import { convertBuilder } from "./convertbuilder.mjs";
import { middleware } from "./middleware.mjs";
import { startCallbackCall } from "./callback.mjs";
import { platform } from "./platform.mjs";
import {startBookpeekDirect,startBookpeekOwnerDirect} from "./bookpeek-direct.mjs";
import { callbackDisposition } from "./zadarma.mjs";

const env = (k, d = "") => (globalThis.Netlify?.env.get(k) ?? process.env[k] ?? d);

export function readConfig() {
  return {
    mode: env("MODE", "test"), // test | live | off
    testPhone: env("TEST_PHONE"),
    hours: BG_HOURS,
    hoursSunday: BG_HOURS,
    shopName: env("SHOP_NAME", "магазина с пчелната отрова"),
    deliveryDays: env("DELIVERY_DAYS", "един до два работни дни"),
    sites: env("SITES", "bg").split(",").map((s) => s.trim()).filter(Boolean),
    inboundAgentId: env("EL_INBOUND_AGENT_ID"),
    maxCallsPerRun: Number(env("MAX_CALLS_PER_RUN", "1")) || 1,
    // CALLS_PAUSED=1 in Netlify stops all outgoing calls, whatever Telegram says (incoming calls still work).
    pausedByEnv: env("CALLS_PAUSED") === "1",
    // Independent, expiring operator grant for a single owner-selected order.
    // This never resumes the scheduler or changes its pause flags.
    singleRelease: env("EDUBEL_SINGLE_CONFIRMATION") || env("CARCHECK_SINGLE_CONFIRMATION"),
    bookpeekRelease: env("BOOKPEEK_NOTIFY_BATCH"),
    bookpeekNativeOwner:env("BOOKPEEK_NATIVE_OWNER") === "1",
    bookpeekNativePilot:env("BOOKPEEK_NATIVE_PILOT"),
    bookpeekNativeReady:Boolean(env("ELEVENLABS_API_KEY")&&env("EL_INBOUND_AGENT_ID")&&env("EL_PHONE_NUMBER_ID")),
    // "zadarma": Zadarma rings the customer and connects them to the agent (see lib/callback.mjs).
    // "elevenlabs": ElevenLabs calls out itself (blocked by Zadarma for Bulgarian numbers).
    callRoute: callRoute(),
    ready:
      callRoute() === "zadarma"
        ? Boolean(env("ZADARMA_KEY") && env("ZADARMA_SECRET") && env("ZADARMA_FROM"))
        : Boolean(env("ELEVENLABS_API_KEY") && env("EL_AGENT_ID") && env("EL_PHONE_NUMBER_ID")),
  };
}

const callRoute = () => (env("CALL_ROUTE", "elevenlabs").toLowerCase() === "zadarma" ? "zadarma" : "elevenlabs");

/** Zadarma settings for the callback: our number, the PBX extension, API key. */
export function zadarmaConfig() {
  return {
    key: env("ZADARMA_KEY"),
    secret: env("ZADARMA_SECRET"),
    from: env("ZADARMA_FROM"),
    sip: env("ZADARMA_SIP"),
  };
}

/** Operational alerts live in OrderDesk. Telegram is an optional backup. */
export function telegramNotify(store) {
  return text => deskNotify(store,text,async summary => {
    const token = env("TELEGRAM_BOT_TOKEN");
    if (!token) return false;
    const chatId = env("TELEGRAM_CHAT_ID") || (await getSettings(store)).telegramChatId;
    return !!chatId && sendTelegram({token,chatId,text:summary});
  });
}

export function realCall(store, clock=()=>new Date()) {
  const dial=makeDialer(store);
  return async args=>{
    const now=clock();
    assertOpen(now);
    const s=await getSettings(store);
    if(s.datedOnly||args.scheduled){
      const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"}).format(now);
      if(!s.datedOnly||s.paused||s.feedbackPaused||args.script!=="feedback"||s.datedOnly.batch!==args.scheduled?.batch||
         s.datedOnly.day!==day||args.scheduled.day!==day||args.variables?.desk_offer!=="gel3"||args.variables?.desk_pilot!=="yes")
        throw Object.assign(new Error("Извън разрешената кампания."),{held:true});
    }
    return dial(args);
  };
}
function assertOpen(now){
  if(!inCallingHours(BG_HOURS,now))throw Object.assign(new Error("Обаждания само между 10:00 и 19:00 ч."),{status:503,outsideHours:true});
}
function makeDialer(store) {
  if (callRoute() === "zadarma") {
    // script: "feedback" = the feedback script bundled in the code (lib/scripts.generated.mjs).
    return ({ to, variables, script = "" }) => startCallbackCall({ store, beforeDial:()=>assertOpen(new Date()), zadarma: zadarmaConfig(), to, variables, script });
  }
  return ({ to, variables, script = "" }) =>
    startCall({
      apiKey: env("ELEVENLABS_API_KEY"),
      agentId: script === "feedback" ? env("EL_FEEDBACK_AGENT_ID") : env("EL_AGENT_ID"),
      phoneNumberId: env("EL_PHONE_NUMBER_ID"),
      provider: env("EL_PHONE_PROVIDER", "sip"),
      to,
      variables,
    });
}

export function realDeps() {
  const config = readConfig();
  const store = openStore();
  const shop = convertBuilder({ sites: config.sites, env });
  const mw = middleware({ env });
  // OrderDesk (PLATFORM_URL, PLATFORM_TOKEN): where the orders live now. The agent takes the orders to call
  // from it and reports every call; after a confirmation OrderDesk confirms the order and makes the waybill.
  const plat = platform({ env });
  return {
    store,
    mw,
    platform: plat,
    cb: plat.enabled
      ? {
          ...shop,
          // If OrderDesk does not answer, fall back to ConvertBuilder for the shops the agent has keys for.
          fetchNewOrders: async (args) => {
            try {
              return await plat.fetchNewOrders({ ...args, sites: config.sites });
            } catch (err) {
              console.error("platform unavailable, reading ConvertBuilder", err.message);
              return shop.fetchNewOrders(args);
            }
          },
          isStillPending: async (rec) => (rec.platformId ? await plat.isStillPending(rec) : await shop.isStillPending(rec)) && (await mw.stillOpen(rec)),
        }
      : // Call only if the order is still pending in ConvertBuilder AND nobody confirmed or shipped it in Middleware.
        { ...shop, isStillPending: async (rec) => (await shop.isStillPending(rec)) && (await mw.stillOpen(rec)) },
    call: realCall(store),
    bookpeekOwnerDirect:args=>startBookpeekOwnerDirect({...args,apiKey:env("ELEVENLABS_API_KEY"),agentId:env("EL_INBOUND_AGENT_ID"),phoneNumberId:env("EL_PHONE_NUMBER_ID"),ownerPhone:config.testPhone}),
    bookpeekDirectCall:args=>startBookpeekDirect({...args,apiKey:env("ELEVENLABS_API_KEY"),agentId:env("EL_INBOUND_AGENT_ID"),phoneNumberId:env("EL_PHONE_NUMBER_ID")}),
    callbackDisposition: (rec) => callbackDisposition({...zadarmaConfig(),phone:rec.phone,startedAt:rec.callingSince}),
    ringSecs: (conversationId) => ringSeconds({ apiKey: env("ELEVENLABS_API_KEY"), conversationId }),
    conversationState: (conversationId) => conversationState({ apiKey: env("ELEVENLABS_API_KEY"), conversationId }),
    notify: telegramNotify(store),
    config,
  };
}

export { env };
