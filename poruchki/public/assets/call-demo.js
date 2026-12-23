// The server supplies a one-use preview permit, never a recipient field.
const voices = {
  carcheck: [["alexandra","Александра"]],
  bookpeek: [["alexandra","Александра"]],
  confirm: [["elena","Елена"],["alexandra","Александра"],["monica","Александра · глас Моника"],["milena","Александра · глас Милена"]],
  feedback: [["elena","Елена"],["nikolay","Николай"]],
};

export function mountDemo(root, { request, esc, refresh }) {
  root.innerHTML = `<section class="co-panel">
    <h3>Проба на глас</h3>
    <p class="co-muted">Само на твоя тестов номер. Данните са примерни. Разговорът не създава поръчка и не променя гласа за клиентите.</p>
    <div class="co-row">
      <label>Сценарий <select data-scenario>
        <option value="confirm">Потвърждение на поръчка</option>
        <option value="carcheck">CarCheck · Как да си купиш кола</option>
        <option value="bookpeek">BookPeek · Изпращане на книги</option>
        <option value="feedback">Обратна връзка</option>
      </select></label>
      <label>Глас <select data-voice></select></label>
      <button type="button" class="btn" data-preview>Преглед</button>
    </div>
    <div data-script aria-live="polite"></div>
  </section>`;
  const panel = root.firstElementChild;
  const get = name => panel.querySelector("[data-" + name + "]");
  const scenario = get("scenario"), voice = get("voice"), preview = get("preview"), script = get("script");
  const lock = active => { scenario.disabled = voice.disabled = preview.disabled = active; };
  const error = message => {
    script.innerHTML = `<p class="co-error" role="alert">${esc(message)}</p>`;
  };
  voice.onchange = () => script.replaceChildren();
  scenario.onchange = () => {
    voice.innerHTML = voices[scenario.value].map(([value,label]) =>
      `<option value="${value}">${esc(label)}</option>`).join("");
    script.replaceChildren();
  };
  scenario.onchange();
  preview.onclick = async () => {
    if (preview.disabled) return;
    lock(true);
    script.textContent = "Проверявам линията…";
    const selection = { scenario: scenario.value, voice: voice.value };
    try {
      const result = await request({ action:"voicePreview", ...selection });
      if (!panel.isConnected) return;
      const suffix = result.phoneLast4;
      const ready = result.canDial === true && /^\d{4}$/.test(suffix) && /^[a-f0-9]{64}$/.test(result.permit);
      script.innerHTML = `<div class="co-item"><div>
        <p class="co-muted">${esc(result.description)}</p>
        <p>„${esc(result.first)}“</p>
        ${ready
          ? `<div class="co-actions"><button type="button" class="btn primary" data-dial>Позвъни ми на •••• ${esc(suffix)}</button></div>`
          : `<p class="co-muted">${esc(result.reason || "Линията не е достъпна.")}</p>`}
      </div></div>`;
      if (!ready) return;
      const dial = get("dial");
      dial.onclick = async () => {
        if (dial.disabled || !dial.isConnected || scenario.value !== selection.scenario || voice.value !== selection.voice) return;
        dial.disabled = true;
        lock(true);
        script.textContent = "Заявявам едно тестово обаждане…";
        try {
          const outcome = await request({ action:"voiceDial", ...selection, permit:result.permit });
          if (outcome?.started !== true) throw new Error("Няма потвърждение от линията. Изчакай преди нов тест.");
          script.textContent = "Заявено е едно обаждане към •••• " + suffix + ". Отговори като клиента от примера.";
        } catch (e) {
          error((e.message || "Няма потвърждение от линията.") + " Няма автоматично повторение.");
        } finally {
          lock(false);
          if (panel.isConnected) Promise.resolve().then(() => refresh?.()).catch(() => {});
        }
      };
    } catch (e) {
      error(e.message || "Прегледът не се зареди.");
    } finally { lock(false); }
  };
}
