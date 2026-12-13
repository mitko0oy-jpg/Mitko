import {openStore} from "../../lib/store.mjs";
import {trainingRequest} from "../../lib/training.mjs";
export default (req:Request)=>trainingRequest(req,{openStore,env:(name:string)=>Netlify.env.get(name)});
export const config={path:"/api/training"};
