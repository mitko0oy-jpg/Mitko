// One personal ChatGPT connection per company. Only digests are kept in settings.
// The owner authorizes a fixed public OAuth client. No URL tokens or master keys.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const origin = "https://mitko-poruchki.netlify.app";
export const resource = origin + "/dot/mcp";
export const client = "orderdesk-dot-chatgpt";
export const scope = "reports.read";
const accessSeconds = 3600;
const lifetime = 90 * 86400_000;
const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
const digest = (s: string) => createHash("sha256").update(s).digest("base64url");
const matches = (s: string, hash: string) => typeof hash === "string" && /^[\w-]{43}$/.test(hash) && timingSafeEqual(Buffer.from(digest(s)), Buffer.from(hash));
const issue = (company: number, kind: string) => kind + "." + company + "." + randomBytes(32).toString("base64url");
export function companyOf(raw: string, type: "code" | "access" | "refresh") {
  const match = /^(code|access|refresh)\.([1-9]\d{0,8})\.[a-zA-Z0-9_-]{43}$/.exec(raw);
  return match && match[1] === type ? Number(match[2]) : 0;
}
export const authorizationMetadata = {
  issuer: origin, authorization_endpoint: origin + "/dot/", token_endpoint: origin + "/dot/token",
  response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [scope, "offline_access"], authorization_response_iss_parameter_supported: true,
};
export const resourceMetadata = {
  resource, authorization_servers: [origin], scopes_supported: [scope], bearer_methods_supported: ["header"],
};
export const challenge = 'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/dot/mcp", scope="' + scope + '"';
type Pending = { owner: number; hash: string; challenge: string; redirect: string; expires: number; scope: string };
type Grant = {
  owner: number; client: string; audience: string; scope: string; accessHash: string; refreshHash: string;
  connectedAt: number; accessUntil: number; expires: number; lastReportAt?: number;
};
export type Link = { pending?: Pending; grant?: Grant };
const noRepeats = (p: URLSearchParams) => new Set(p.keys()).size === Array.from(p.keys()).length;
const validScopes = (s: string) => {
  const list = s.split(" ");
  return list.includes(scope) && list.every(x => x === scope || x === "offline_access");
};
export function status(link: Link, now = Date.now()) {
  const g = link.grant;
  const iso = (n?: number) => n ? new Date(n).toISOString() : null;
  return { connected: !!g && g.expires > now, connectedAt: iso(g?.connectedAt), lastReportAt: iso(g?.lastReportAt), expiresAt: iso(g?.expires) };
}
export function consent(query: string, company: number, owner: number, allow: boolean, now = Date.now()) {
  if (typeof query !== "string" || query.length > 12000) return null;
  const p = new URLSearchParams(query);
  const redirect = p.get("redirect_uri") || "", state = p.get("state") || "", pkce = p.get("code_challenge") || "";
  const requested = p.get("scope") ?? scope;
  if (!noRepeats(p) || p.get("client_id") !== client || p.get("response_type") !== "code" ||
      redirect !== callback || !state || state.length > 4096 || p.get("code_challenge_method") !== "S256" ||
      !/^[A-Za-z0-9_-]{43}$/.test(pkce) || !validScopes(requested) || p.get("resource") !== resource) return null;
  const url = new URL(redirect);
  url.searchParams.set("state", state);
  url.searchParams.set("iss", origin);
  if (!allow) {
    url.searchParams.set("error", "access_denied");
    return { redirect: url.href };
  }
  const code = issue(company, "code");
  url.searchParams.set("code", code);
  const pending: Pending = { owner, hash:digest(code), challenge:pkce, redirect, expires:now+180000, scope:requested };
  return { redirect: url.href, pending };
}
export function tokenRequest(p: URLSearchParams) {
  if (!noRepeats(p) || p.get("client_id") !== client || p.has("client_secret") ||
      (p.has("resource") && p.get("resource") !== resource)) return null;
  const type = p.get("grant_type");
  if (type !== "authorization_code" && type !== "refresh_token") return null;
  const raw = p.get(type === "authorization_code" ? "code" : "refresh_token") || "";
  const company = companyOf(raw, type === "authorization_code" ? "code" : "refresh");
  return company ? { company, raw, type, p } : null;
}
// Must be called under the company lock so a code/refresh can be redeemed only once.
export function redeem(req: NonNullable<ReturnType<typeof tokenRequest>>, link: Link, now = Date.now()) {
  const {company, raw, type, p} = req;
  const old = link.grant;
  let owner:number, granted:string, expires:number, connectedAt:number, lastReportAt:number|undefined;
  if (type === "authorization_code") {
    const code = link.pending;
    const verifier = p.get("code_verifier") || "";
    if (!code || now >= code.expires || !matches(raw,code.hash) || p.get("redirect_uri") !== code.redirect ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !matches(verifier,code.challenge)) return null;
    owner = code.owner;
    granted = code.scope;
    expires = now + lifetime;
    connectedAt = now;
  } else {
    if (!old || old.expires <= now || old.client !== client || old.audience !== resource ||
        !validScopes(old.scope) || !matches(raw,old.refreshHash)) return null;
    owner = old.owner;
    granted = old.scope;
    expires = old.expires;
    connectedAt = old.connectedAt;
    lastReportAt = old.lastReportAt;
  }
  if (p.has("scope") && (!validScopes(p.get("scope")!) || p.get("scope")!.split(" ").some(s => !granted.split(" ").includes(s)))) return null;
  const access_token = issue(company,"access"), refresh_token = issue(company,"refresh");
  const expires_in = Math.min(accessSeconds, Math.floor((expires-now)/1000));
  if (expires_in < 1) return null;
  const grant: Grant = { owner, client, audience:resource, scope:granted, accessHash:digest(access_token), refreshHash:digest(refresh_token),
    connectedAt, accessUntil:now+expires_in*1000, expires, lastReportAt };
  return {
    next: {grant, ...(type === "refresh_token" && link.pending ? {pending:link.pending} : {})} as Link,
    result: { access_token, refresh_token, scope:granted, token_type:"Bearer", expires_in }
  };
}
export function authorized(raw: string, link: Link, now = Date.now()) {
  const g = link.grant;
  return g && g.client === client && g.audience === resource && validScopes(g.scope) && g.accessUntil > now &&
    g.expires > now && matches(raw,g.accessHash) ? g : null;
}
