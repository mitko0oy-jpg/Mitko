// Public sign-up creates a new, independent tenant. An email is a login identifier,
// never proof of ownership and never a way to join a company with the same name.
import { createHash } from "node:crypto";
import { newSession, getUser, hashPassword, validEmail } from "./auth.mts";
import { hit, one, setSetting } from "./db.mts";
import { bad, forbidden, json, tooMany } from "./http.mts";
import { MASTER_HEADER } from "./master-key.mts";

const control = "platform:registration";
const closed = () => forbidden("Временно не приемаме нови регистрации. Съществуващите профили могат да влизат.");

const enabled = `EXISTS (
    SELECT 1 FROM users u JOIN companies c ON c.id = u.company_id
    WHERE u.is_owner AND u.role='admin' AND c.archived_at IS NULL
  ) AND coalesce((SELECT value FROM settings WHERE key=$1),'true'::jsonb)='true'::jsonb`;

export async function registrationOpen(): Promise<boolean> {
  const r = await one<{open:boolean}>(`SELECT ${enabled} AS open`,[control]);
  return r?.open === true;
}

// Called only after checking the platform owner's browser session.
export async function changeRegistration(open: unknown) {
  if (typeof open !== "boolean") throw bad("state", "Избери дали регистрацията е отворена.");
  await setSetting(control,open);
  return registrationOpen();
}

function nameField(input: unknown, limit: number, message: string) {
  if (typeof input !== "string" || /[\u0000-\u001f<>]/.test(input)) throw bad("name", message);
  const name = input.trim().replace(/\s+/g," ");
  if (name.length < 2 || name.length > limit || !/[\p{L}\p{N}]/u.test(name)) throw bad("name", message);
  return name;
}

export async function register(req: Request, ip: string, input: any) {
  if (req.headers.has(MASTER_HEADER) || await getUser(req)) {
    throw forbidden("Вече си в профила си. За нова регистрация използвай отделен прозорец в режим инкогнито.");
  }
  if (!await hit("register:ip:"+ip, 18, 600)) throw tooMany();
  if (!await registrationOpen()) throw closed();
  const company = nameField(input?.company,120,"Въведи име на фирма или магазин от 2 до 120 знака.");
  const name = nameField(input?.name,80,"Въведи името си от 2 до 80 знака.");
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = input?.password;
  if (email.length > 200 || !validEmail(email) || /[<>,;:"\\\u0000-\u001f]/.test(email) ||
      !/^[^@\s]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(email))
    throw bad("email","Провери имейла за вход.");
  if (typeof password !== "string" || password.trim().length < 6 || password.length > 200)
    throw bad("password","Избери парола от 6 до 200 знака.");
  if (input.terms !== true) throw bad("terms","Прочети и приеми условията за ползване.");
  const key = createHash("sha256").update(email).digest("hex");
  if (!await hit("register:email:"+key, 6, 1800) || !await hit("register:new:"+ip, 6, 3600)) throw tooMany();
  const hash = await hashPassword(password);
  const session = newSession(req);
  // One statement, including the final open-state check. A unique-email conflict
  // rolls back every insert, even if a different server receives a second click.
  try {
    const row = await one(`WITH created AS (
        INSERT INTO companies (name) SELECT $2::text WHERE ${enabled} RETURNING id
      ), admin AS (
        INSERT INTO users (company_id, name, email, password_hash, role, is_owner)
          SELECT id,$3,$4,$5,'admin',false FROM created RETURNING id,company_id
      ), tier AS (
        INSERT INTO settings (key,value)
          SELECT 'tier@'||company_id, jsonb_build_object('level',1,'extra',0) FROM admin
      ), marked AS (
        INSERT INTO settings (key,value)
          SELECT 'signup@'||company_id, jsonb_build_object('source','registration','adminId',id,'acceptedAt',now()) FROM admin
      )
      INSERT INTO sessions (token_hash,user_id,expires_at)
        SELECT $6,id,now()+make_interval(days=>$7) FROM admin RETURNING user_id`,
      [control,company,name,email,hash,session.hash,session.days]);
    if (!row) throw closed();
  } catch (e: any) {
    if (e?.code === "23505" && e?.constraint === "users_email_key")
      throw bad("email","Не можах да създам профил с този имейл. Ако вече имаш профил, избери „Вход“.");
    throw e;
  }
  return json({ok:true}, 201, {"set-cookie":session.cookie});
}
