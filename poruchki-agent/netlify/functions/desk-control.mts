import {env,realDeps} from "../../lib/config.mjs";
import {deskRequest} from "../../lib/desk-control.mjs";
export default (req:Request)=>deskRequest(req,{env,realDeps});
export const config={path:"/api/desk-control",method:"POST"};
