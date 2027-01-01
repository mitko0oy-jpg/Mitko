// The print document exists only in this tab, never as a public PDF or URL.
// Both images are static. The QR contains only https://edubel.bg/moite-uroci.
const sheet = `
  <article>
    <header>
      <img src="/assets/edu-sheet-logo.png" alt="ЕДУ БЕЛ" width="220" height="160">
      <span>НВО след 7. клас</span>
    </header>
    <section>
      <h1>Литературата оживява</h1>
      <p class="subtitle">27 теми по литература с карти, уроци и игри</p>
    </section>
    <section class="portal">
      <img src="/assets/edu-sheet-qr.png" alt="QR код за вход в „Моите уроци“" width="666" height="666">
      <p>Сканирай QR кода с камерата на телефона или отвори адреса в браузъра.<b>edubel.bg/moite-uroci</b></p>
    </section>
    <dl>
      <div><dt>Потребителско име (имейл)</dt><dd id="email"></dd></div>
      <div><dt id="label">Начална парола</dt><dd id="password"></dd></div>
    </dl>
    <ol>
      <li><p>Въведи данните си и натисни <b>„Вход“</b>. В „Моите уроци“ избери <b>„Отвори 27-те урока“</b>.</p></li>
      <li id="change"><p>При първото влизане смени началната парола. Отвори <b>edubel.bg/member</b>, избери „Детайли“ и запази новата си парола.</p></li>
      <li id="start"><p>Избери произведение от каталога. Можеш да гледаш урока, да чуеш записа и да решиш загадките.</p></li>
      <li><p>Ако забравиш паролата си, избери <b>„Забравена парола?“</b> на страницата за вход и провери имейла си.</p></li>
    </ol>
    <footer>
      <p>Изчакай няколко минути след получаването на пратката. Ако нямаш достъп, обади ни се.</p>
      <b>0893 42 52 92</b>
    </footer>
  </article>`;

let busy = false;

export async function printEduSheet({ email, password, mode }, size = "A5") {
  const fresh = mode === "new";
  if (!["A4", "A5"].includes(size) || !["new", "existing"].includes(mode) ||
      typeof email !== "string" || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
      (fresh && (typeof password !== "string" || !password || password.length > 64 || /\s/.test(password)))) {
    throw new Error("Провери данните за вход и формата на листа.");
  }
  if (busy) throw new Error("Изчакай предишния печат да приключи.");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.title = "Лист за достъп до ЕДУ БЕЛ";
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;pointer-events:none";
  let timer;
  const clear = () => {
    clearTimeout(timer);
    window.removeEventListener("pagehide", clear);
    frame.contentDocument?.body?.replaceChildren();
    frame.remove();
    busy = false;
  };
  busy = true;
  try {
    document.body.append(frame);
    window.addEventListener("pagehide", clear, { once: true });
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    doc.documentElement.lang = "bg";
    doc.title = frame.title;
    const css = doc.createElement("link");
    css.rel = "stylesheet";
    css.href = "/assets/edu-sheet.css";
    const ready = new Promise((resolve, reject) => {
      css.onload = resolve;
      css.onerror = reject;
    });
    const page = doc.createElement("style");
    page.textContent = size === "A4" ? "@page{size:A4 portrait;margin:0}" : "@page{size:A5 portrait;margin:0}";
    doc.head.append(css, page);
    doc.body.className = size === "A4" ? "a4" : "a5";
    doc.body.innerHTML = sheet; // Static markup only. Personal data goes into text nodes below.
    doc.getElementById(fresh ? "start" : "change").remove();
    const login = doc.getElementById("email");
    const secret = doc.getElementById("password");
    if (email.length > 39) login.className = "small";
    if (fresh && password.length > 39) secret.className = "small";
    if (!fresh) {
      doc.getElementById("label").textContent = "Парола";
      secret.className = "plain";
    }
    await Promise.race([
      Promise.all([ready, ...Array.from(doc.images, img => img.decode()), doc.fonts.ready]),
      new Promise((_, reject) => { timer = setTimeout(reject, 15000); })
    ]);
    clearTimeout(timer);
    if (!frame.isConnected || typeof win.print !== "function") throw new Error();
    login.textContent = email;
    secret.textContent = fresh ? password : "Използвай паролата си за ЕДУ БЕЛ.";
    const paper = doc.querySelector("article");
    if (paper.scrollHeight > paper.clientHeight + 1 || paper.scrollWidth > paper.clientWidth + 1) throw new Error();
    win.addEventListener("afterprint", clear, { once: true });
    timer = setTimeout(clear, 120000);
    win.print();
  } catch {
    clear();
    throw new Error("Листът не се зареди за печат. Провери връзката и опитай отново.");
  }
}
