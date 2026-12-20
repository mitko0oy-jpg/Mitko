import { api } from "/assets/app.js";

const el = (id) => document.getElementById(id);
const query = location.search;
const authorizing = new URLSearchParams(query).has("client_id");
const stamp = new Intl.DateTimeFormat("bg-BG", {
  timeZone: "Europe/Sofia", dateStyle: "short", timeStyle: "short",
});
const pretty = (date, missing = "—") => date && Number.isFinite(Date.parse(date)) ? stamp.format(new Date(date)) : missing;
const controls = document.querySelectorAll("button");
let busy = false;

async function perform(fn) {
  if (busy) return;
  busy = true;
  controls.forEach(button => button.disabled = true);
  el("error").hidden = el("retry").hidden = true;
  try {
    await fn();
  } catch (error) {
    el("error").textContent = error.message || "Неуспешна връзка с OrderDesk.";
    el("error").hidden = false;
    el("retry").hidden = !el("details").hidden;
  } finally {
    busy = false;
    el("loading").hidden = true;
    controls.forEach(button => button.disabled = false);
  }
}

async function load() {
  const d = await api("/api/dot");
  if (typeof d?.connected !== "boolean") throw new Error("Не успях да проверя връзката с dot.");
  el("company").textContent = d.companyName;
  el("title").textContent = authorizing ? "Да свържа ли ChatGPT dot с OrderDesk?" : "ChatGPT dot";
  el("details").hidden = false;
  el("status").hidden = el("manage").hidden = authorizing;
  el("consent").hidden = !authorizing;
  el("replace").hidden = !d.connected;
  el("state").textContent = d.connected ? "Връзката е активна" : "Няма активна връзка";
  el("state").classList.toggle("active", d.connected);
  el("start").hidden = el("plugin").hidden = d.connected;
  el("dates").hidden = el("revoke").hidden = !d.connected;
  el("connectedAt").textContent = pretty(d.connectedAt);
  el("lastReportAt").textContent = pretty(d.lastReportAt, "Още няма");
  el("expiresAt").textContent = pretty(d.expiresAt);
}

for (const action of ["allow", "deny"]) {
  el(action).onclick = () => perform(async () => {
    if (!authorizing) return;
    const result = await api("/api/dot", { method: "POST", body: { action, query } });
    const target = URL.canParse(result?.redirect) ? new URL(result.redirect) : null;
    if (!target || target.origin !== "https://chatgpt.com" || target.username || target.password ||
      !(target.pathname === "/connector_platform_oauth_redirect" || /^\/connector\/oauth\/[a-zA-Z0-9._~-]+$/.test(target.pathname))) {
      throw new Error("Невалиден адрес за връщане. Започни свързването отново от ChatGPT.");
    }
    location.replace(target.href);
  });
}

el("revoke").onclick = () => {
  if (!confirm("Да прекратя ли достъпа на dot до справките на тази фирма?")) return;
  perform(async () => {
    await api("/api/dot", { method: "POST", body: { action: "revoke" } });
    el("details").hidden = true;
    await load();
  });
};
el("refresh").onclick = el("retry").onclick = () => perform(load);
perform(load);
