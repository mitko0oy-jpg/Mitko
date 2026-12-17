import { env, realDeps } from "../../lib/config.mjs";
import { pickupTestRequest } from "../../lib/pickup-test.mjs";

export default (req:Request) => pickupTestRequest(req,{env,realDeps});
export const config={path:"/api/pickup-test"};
