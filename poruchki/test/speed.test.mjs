// Speed: what runs on every page (the bell, the orders list) must not read every order for every unfinished cart.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { NetlifyDB } from "@netlify/database-dev";
import { MATCH, ORDERED } from "../netlify/lib/leads.mts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("unfinished carts find their order through the phone and e-mail indexes, not by reading every order", async () => {
  // 11.12.2026: with ~5000 orders and ~500 carts the count took ~1,3 s – on every page twice (the bell) and once more in Поръчки.
  // The cart is matched by phone OR e-mail; without an index for the e-mail the phone index could not be used either.
  const db = new NetlifyDB({ logger: () => {} });
  const url = await db.start();
  const c = new pg.Client({ connectionString: url });
  try {
    await db.applyMigrations(path.join(root, "netlify/database/migrations"));
    await c.connect();
    await c.query("INSERT INTO companies (id, name) VALUES (1, 'Тест') ON CONFLICT DO NOTHING");
    await c.query("INSERT INTO shops (id, label, domain, company_id) VALUES ('bg', 'BG', 'bg.example', 1), ('edu', 'Edu', 'edu.example', 1) ON CONFLICT DO NOTHING");
    await c.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, phone, email, customer_name)
       SELECT CASE WHEN g % 3 = 0 THEN 'edu' ELSE 'bg' END, g, g::text, now() - (g || ' minutes')::interval * 9, (now() - (g || ' minutes')::interval * 9)::date, 'completed',
              '+359 88 ' || lpad((1000000 + g * 7)::text, 7, '0'), CASE WHEN g % 4 = 0 THEN g || '@no.email' ELSE 'client' || g || '@example.com' END, 'Клиент ' || g
         FROM generate_series(1, 3000) g`,
    );
    // 300 carts: every sixth has the phone of an order (written another way), every seventh the e-mail of one, the rest never ordered.
    await c.query(
      `INSERT INTO leads (shop, sid, phone, email, name, first_at, last_at, status)
       SELECT CASE WHEN g % 2 = 0 THEN 'edu' ELSE 'bg' END, 's' || g,
              CASE WHEN g % 6 = 0 THEN '088' || lpad((1000000 + g * 7)::text, 7, '0') ELSE '089' || lpad((5000000 + g)::text, 7, '0') END,
              CASE WHEN g % 7 = 0 THEN 'client' || (g + 1) || '@example.com' ELSE '' END, 'Количка ' || g,
              now() - interval '20 days', now() - (g || ' minutes')::interval, 'open'
         FROM generate_series(1, 300) g`,
    );
    await c.query("ANALYZE orders");
    await c.query("ANALYZE leads");

    const count = `SELECT count(*)::int AS n FROM leads l ${MATCH} WHERE NOT ${ORDERED} AND l.status = 'open' AND l.last_at > now() - interval '30 days'`;
    const plan = (await c.query("EXPLAIN " + count)).rows.map((r) => r["QUERY PLAN"]).join("\n");
    assert.match(plan, /orders_phone_key_idx/, plan);
    assert.match(plan, /orders_email_key_idx/, plan);

    // And the answer is the same as counting by hand: a cart is „поръчал“ by the same last 9 digits or the same e-mail.
    const byHand = (
      await c.query(
        `SELECT count(*)::int AS n FROM leads l
          WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE right(regexp_replace(o.phone, '\\D', '', 'g'), 9) = right(regexp_replace(l.phone, '\\D', '', 'g'), 9))
            AND NOT EXISTS (SELECT 1 FROM orders o WHERE l.email <> '' AND lower(o.email) = l.email)`,
      )
    ).rows[0].n;
    const t = performance.now();
    const n = (await c.query(count)).rows[0].n;
    const ms = performance.now() - t;
    assert.equal(n, byHand);
    assert.ok(n > 150 && n < 300, String(n));
    assert.ok(ms < 1500, `the count took ${Math.round(ms)} ms`);
  } finally {
    await c.end().catch(() => {});
    await db.stop();
  }
});
