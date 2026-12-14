import {api} from "./app.js";

const $ = id => document.getElementById(id);
const form = $("register");
const password = $("password");
function showPassword(visible) {
  password.type = visible ? "text" : "password";
  $("show").textContent = visible ? "Скрий" : "Покажи";
  $("show").setAttribute("aria-pressed", String(visible));
}
$("show").onclick = () => showPassword(password.type === "password");

$("copy").onclick = async () => {
  const url = location.origin + "/registracia/";
  try {
    await navigator.clipboard.writeText(url);
    $("copied").textContent = "Линкът е копиран.";
  } catch { $("copied").textContent = url; }
};

async function load() {
  try {
    const me = await api("/api/auth/me");
    if (me.user) {
      $("current").textContent = "Текуща фирма — " + me.user.company;
      $("manage").hidden = !me.user.owner;
      $("account").hidden = false;
      $("dashboard").hidden = false;
      $("signin").hidden = true;
    } else if (me.registrationOpen) {
      $("ready").hidden = false;
    } else {
      $("status").textContent = "Временно не приемаме нови регистрации. Ако вече имаш профил, можеш да влезеш.";
      return;
    }
    $("status").hidden = true;
  } catch {
    $("status").textContent = "Регистрацията не се зареди. Презареди страницата след малко.";
  }
}

form.onsubmit = async ev => {
  ev.preventDefault();
  const submit = $("create");
  if (submit.disabled) return;
  const data = new FormData(form);
  showPassword(false);
  $("error").hidden = true;
  submit.disabled = true;
  submit.textContent = "Създавам профила…";
  try {
    await api("/api/auth/register", {method:"POST",body:{
      company:data.get("company"),name:data.get("name"),email:data.get("email"),
      password:data.get("password"),terms:data.has("terms")
    }});
    form.reset();
    location.replace("/magazini/");
  } catch (e) {
    $("error").textContent = e.message;
    $("error").hidden = false;
    submit.disabled = false;
    submit.textContent = "Създай профил и продължи →";
  }
};
window.addEventListener("pageshow", ev => { if (ev.persisted) location.reload(); });
await load();
