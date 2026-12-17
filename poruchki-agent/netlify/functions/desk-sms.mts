import {env, zadarmaConfig} from "../../lib/config.mjs";
import {openStore} from "../../lib/store.mjs";
import {deskSmsRequest} from "../../lib/desk-sms.mjs";

export default (req:Request) => deskSmsRequest(req, {env, zadarmaConfig, openStore});
export const config = {path:"/api/desk-sms", method:"POST"};
