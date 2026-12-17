// Isolated content script. No listeners, navigation, submissions or access to account data.
// Controls are discovered again on each call. Identifiers alone never authorize a write.
(() => {
  "use strict";
  const norm = s => String(s ?? "").normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
  const trimLabel = s => norm(s).replace(/[\s:*]+$/u, "").replace(/^\*\s*/u, "");
  const visible = el => !!el?.isConnected && !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
    el.getClientRects().length > 0 && (el.checkVisibility?.({opacityProperty:true,visibilityProperty:true}) ??
      getComputedStyle(el).visibility === "visible");
  const elements = (root, selector) => [...root.querySelectorAll(selector)].filter(visible);
  const heading = "h1,h2,h3,h4,h5,h6,legend,[role=heading],.modal-title,.panel-title,.card-title";
  const modal = "dialog,[role=dialog],.modal";
  const fieldSelector = "input,textarea,select";
  const labels = el => {
    const names = [...(el.labels || [])].filter(visible).map(l => l.innerText);
    const aria = el.getAttribute("aria-label");
    if (aria) names.push(aria);
    for (const id of (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) {
      const label = document.getElementById(id);
      if (visible(label)) names.push(label.innerText);
    }
    const before = el.previousElementSibling;
    if (!names.length && before?.tagName === "LABEL" && !before.htmlFor && visible(before)) names.push(before.innerText);
    if (!names.length && el.placeholder) names.push(el.placeholder);
    return [...new Set(names.map(trimLabel).filter(Boolean))];
  };
  const lookup = /^(?:(?:номер|№|no\.?) (?:на )?)?(?:товарителница(?:та)?|тов\.|пратка(?:та)?)(?: (?:номер|№))?$/u;
  const source = /(?:товарителница(?:та)?|тов\.|пратка(?:та)?)\s*(?:номер|№|no\.?|#|:)?[ :#№]*(\d{6,20})(?![\p{L}\p{N}\-\/])/gu;
  const alien = /подател|изпращач|заявител|заявка за|данни за връщане|(?:стар|предишен|текущ|първоначален) получател|sender|shipper|originator|return|oldrecipient|password|username|login|otp|verification|pin\b|парола|пин код/u;
  const transfer = /^(?:(?:преизпращане|пренасочване)(?: на пратка(?:та)?)?(?: (?:към|до|за|на) (?:нов|друг) получател)?|(?:смяна|промяна) на (?:данни(?:те)? (?:на|за) )?получател(?:я)?)(?: [–-]?)?$/u;
  const operation = h => transfer.test(trimLabel(h.innerText).replace(/(?:на |[–-] )?(?:товарителница(?:та)?|тов\.|пратка(?:та)?)\s*(?:номер|№|no\.?|#|:)?[ :#№]*\d{6,20}/gu,"").replace(/\s+/gu," ").trim());
  const recipient = /^(?:(?:данни|информация) (?:за|на) )?(?:(?:нов|друг) )?получател(?:я)?$/u;
  const hasRecipient = /(?:нов|друг) получател|(?:смяна|промяна) на (?:данни(?:те)? (?:на|за) )?получател/u;
  const names = {name:"Име",phone:"Телефон",officeId:"Код на офис",city:"Град",address:"Адрес",cod:"Наложен платеж"};
  const allowed = {
    name:/^(?:име(?: и фамилия)?|три имена|имена|наименование|име на клиент)$/u,
    phone:/^(?:(?:мобилен )?телефон(?:ен номер)?|тел\.?)$/u,
    officeId:/^(?:код|номер|№|id) (?:на )?(?:офис|автомат)(?:\s*\/\s*автомат)?$/u,
    city:/^(?:населено място|град|град\/село)$/u,
    address:/^(?:пълен )?адрес(?: за доставка)?$/u,
    cod:/^(?:(?:сума|стойност) (?:на )?)?(?:наложен платеж|н\.?\s*п\.?|cod)(?:\s*\(?(?:в )?(?:eur|евро|€|лв\.?|bgn|usd)\)?)?$/u,
  };
  const euro = /€|\beur\b|евро/u;
  const otherMoney = /\b(?:bgn|usd|gbp|ron|huf|pln|czk)\b|(?<!\p{L})(?:лева|лв)(?!\p{L})|[$£]/u;
  const cents = v => /^\d{1,8}([.,]\d{1,2})?$/.test(v) ? Math.round(Number(v.replace(",", ".")) * 100) : NaN;
  const place = s => norm(s).replace(/^\[\d{4}\]\s*/u,"").replace(/^(?:гр\.?|с\.?|град|село)\s+/u,"");
  const equivalent = (key, a, b) => key === "cod" ? cents(a) === cents(b) :
    key === "city" ? place(a) === place(b) :
    key === "phone" ? a.replace(/[\s()\-]/gu, "").replace(/^(?:\+359|00359|359|0)/, "") ===
      b.replace(/[\s()\-]/gu, "").replace(/^(?:\+359|00359|359|0)/, "") : norm(a) === norm(b);
  const input = el => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement &&
    ["text", "tel", "number", "search"].includes(el.type);
  const writable = (el,citySearch=false) => input(el) && !el.matches(':disabled,[readonly],[aria-disabled=true],[aria-readonly=true]') &&
    (citySearch || (!el.hasAttribute("list") && !el.matches('[role=combobox],[aria-autocomplete]'))) &&
    !/one-time-code|password|username|cc-|webauthn/.test(el.autocomplete || "");
  const identity = el => norm([el.name,el.id,el.className,el.placeholder].join(" "));
  const identify = (el, root) => {
    const tags = labels(el);
    if (!tags.length || alien.test(identity(el)) || tags.some(t=>alien.test(t)) ||
        (el.form && el.form!==root && !root.contains(el.form))) return null;
    let group = false;
    for (let box = el.parentElement; box && box !== root; box = box.parentElement) {
      const titles = [...box.children].filter(c=>c.matches(heading) && visible(c)).map(c=>trimLabel(c.innerText));
      titles.push(trimLabel(box.getAttribute("aria-label")));
      if (alien.test(identity(box)) || titles.some(t=>alien.test(t))) return null;
      if (titles.some(t=>recipient.test(t))) group = true;
    }
    const keys = tags.map(tag=>{
      const plain = tag.replace(/^(?:(?:нов )?получател(?:я)?)\s*[-–:]?\s+/u,"")
        .replace(/ (?:на|за) (?:нов(?:ия)? )?получател(?:я)?$/u,"");
      const key = Object.keys(allowed).find(k=>allowed[k].test(plain));
      return key === "cod" || group || plain !== tag ? key : null;
    });
    if (!keys[0] || !keys.every(k=>k===keys[0])) return null;
    return {el,key:keys[0],tag:tags.join(" ")};
  };

  const stop = reason => ({ready:false,canSearch:false,reason,fields:[],problems:[]});
  const validJob = job => job.currency === "EUR" && Number.isFinite(job.cod) && job.cod > 0 &&
    Math.abs(Math.round(job.cod*100)-job.cod*100)<=0.00001 && !!norm(job.name) &&
    /^(?:0|\+?359|00359)?[2-9]\d{8}$/.test(String(job.phone||"").replace(/[\s()\-]/gu,"")) &&
    ["office","automat","address"].includes(job.type);

  // The actual MySpeedy "forward" page shares its template with new shipments.
  // Require the specific route, one matching form, its original number, and
  // the recipient section together. Never fall back to guessing on this page.
  function forward(job,no) {
    const forms = elements(document,"form.form-new-cons");
    const root = forms[0];
    if (forms.length!==1) return stop("Отвори формата за преизпращане на пратката.");
    const titles = elements(root,"h3").map(h=>trimLabel(h.innerText)).filter(t=>t.startsWith("преизпращане"));
    const number = titles[0]?.match(/^преизпращане на пратка (?:№\s*)?(\d{6,20})$/u)?.[1];
    if (titles.length!==1 || number!==no || [...norm(root.innerText).matchAll(source)].some(m=>m[1]!==no))
      return stop("Номерът в заглавието на Спиди не съвпада с първоначалната товарителница.");
    if (!elements(root,"h5").some(h=>trimLabel(h.innerText)==="получател"))
      return stop("Не разпознавам секцията за получателя.");
    if (!validJob(job) || !norm(job.city) || (job.type==="address" ? !norm(job.address) : !/^\d{1,12}$/.test(String(job.officeId||""))))
      return stop("Провери получателя, населеното място, доставката и сумата в OrderDesk.");
    const control = id => {
      const all = document.querySelectorAll("#"+id);
      return all.length===1 && root.contains(all[0]) && all[0].form===root ? all[0] : null;
    };
    const pay = control("payer-select");
    const selected = pay?.selectedOptions?.[0];
    const payer = visible(pay) && selected ? norm(selected.textContent).replace(/^\d+[.)-]?\s+/u,"") : "";
    const info = ["подател","получател","трета страна"].includes(payer) ? {payer} : {};
    const block = reason => ({...stop(reason),...info});
    if (payer!=="подател") return block("Провери платеца. Помощникът попълва само при избран подател.");
    const individual = control("receiver-individual-check"), country = control("receiver-country-input");
    const office = control("receiver-office-toggle-check"), include = control("incl-cod-shipping-check");
    if (!individual?.matches('input[type=checkbox]:checked') || norm(country?.value)!=="българия")
      return block("Провери дали получателят е физическо лице в България.");
    if (!include?.matches('input[type=checkbox]') || include.checked)
      return block("Провери дали доставката се добавя към наложения платеж.");
    if (!office?.matches('input[type=checkbox]') || (office.checked && job.type==="address"))
      return block("Провери дали е избрана правилната доставка.");
    for (const id of ["receiver-phone-2-input","receiver-contact-input","receiver-email-input"]) {
      const extra = control(id);
      if (!extra || norm(extra.value)) return block("Провери допълнителните данни за контакт на получателя.");
    }
    const inputs = {
      phone:control("receiver-phone-1-input"),name:control("receiver-name-input"),
      city:control("receiver-locality-input"),cod:control("cod-input")
    };
    const values = {phone:String(job.phone).trim(),name:String(job.name).trim(),city:String(job.city).trim(),cod:job.cod.toFixed(2)};
    const money = norm(inputs.cod?.parentElement?.parentElement?.innerText);
    if (otherMoney.test(money)) return block("Провери валутата на наложения платеж.");
    const plan = [], problems = [];
    for (const [key,el] of Object.entries(inputs)) {
      if (!el || !input(el) || alien.test(identity(el)) || labels(el).some(t=>alien.test(t)))
        return block("Провери поле „"+names[key]+"“ в MySpeedy.");
      const current = el.value.trim(), value = values[key];
      // Some disabled money controls display 0 before locality is selected.
      if (current && !(key==="cod" && el.disabled && cents(current)===0)) {
        if (!equivalent(key,current,value))
          return block("Разлика в поле „"+names[key]+"“. Провери данните преди промяна.");
        if (key==="cod" && (!visible(el) || !euro.test(money) || el.disabled))
          problems.push("Провери дали наложеният платеж е активен и в евро.");
        continue;
      }
      if (!visible(el) || !writable(el,key==="city") || (key==="cod" && !euro.test(money))) {
        problems.push(key==="cod" ? "След избор на доставка провери наложения платеж в евро и попълни отново." : "Провери поле „"+names[key]+"“.");
        continue;
      }
      if (/[\r\n]/.test(value) || (el.maxLength>=0 && value.length>el.maxLength))
        return block("Провери дължината на поле „"+names[key]+"“.");
      plan.push({key,el,value,searchOnly:key==="city"});
    }
    problems.unshift(job.type==="address" ? "Избери населеното място от списъка и провери пълния адрес." :
      "Избери населеното място от списъка и провери "+(job.type==="office" ? "офис" : "автомат")+" № "+job.officeId+".");
    return {...info,ready:plan.length>0,canSearch:false,fields:plan.map(t=>names[t.key]),plan,problems,
      reason:plan.length ? "Провери получателя, избора на доставка и наложения платеж." :
        "Провери сумата, таксата и платеца в MySpeedy. Потвърди само при съвпадение."};
  }
  function context(job) {
    const no = String(job?.trackingNo ?? "");
    if (location.origin !== "https://myspeedy.speedy.bg" || window !== window.top || !/^\d{6,20}$/.test(no))
      return stop("Провери сайта и номера на товарителницата.");
    if (elements(document, 'input[type=password],input[autocomplete=one-time-code]').length)
      return stop("Влез в MySpeedy и отвори „Пратки“.");
    const dialogs = elements(document, modal);
    const path = location.pathname.replace(/\/$/,"");
    if (path==="/shipment/redirect")
      return stop("Тук се променя само доставката. Избери преизпращане към нов получател.");
    if (path==="/consignments/forward") return dialogs.length ? stop("Затвори допълнителния прозорец в MySpeedy.") : forward(job,no);
    if (path!=="/shipment/to-report") return stop("Отвори списъка с пратки в MySpeedy.");
    if (dialogs.length > 1) return stop("Остави отворен само прозореца за преизпращане.");
    const heads = elements(dialogs[0] || document, heading);
    const found = heads.filter(operation);
    if (!found.length) {
      const result = stop("Отвори пратката и избери преизпращане към нов получател.");
      if (dialogs.length) return result;
      const actual = elements(document,"input#consignment-number");
      const searchBtn = elements(document,"#btn-search");
      const candidates = elements(document,"input").filter(el=>{
        const tags = labels(el);
        if (!writable(el) || alien.test(identity(el))) return false;
        if (el===actual[0] && searchBtn.length===1 && trimLabel(searchBtn[0].innerText)==="търси")
          return !tags.some(tag=>alien.test(tag));
        return tags.length && tags.every(t=>lookup.test(t) && !t.includes("пратка"));
      });
      if (actual.length && (actual.length!==1 || candidates[0]!==actual[0])) return result;
      if (candidates.length === 1 && (!candidates[0].value.trim() || candidates[0].value.trim() === no)) {
        result.canSearch = true;
        result.filter = candidates[0];
        result.reason = "Попълни номера и натисни „Търси“ в MySpeedy.";
      }
      return result;
    }
    if (found.length !== 1) return stop("Има повече от една форма за промяна.");
    const root = dialogs[0] || found[0].closest("form,main,[role=main]");
    if (!root || alien.test(identity(root)) || elements(root,"form").length > 1)
      return stop("Не разпознавам еднозначно формата за преизпращане.");
    if (!heads.some(h=>root.contains(h) && hasRecipient.test(norm(h.innerText))))
      return stop("Избери смяна на получател. Само промяна на адреса не е достатъчна.");
    const text = norm(root.innerText);
    if (/(?:невалидна|грешна|нова) (?:товарителница|пратка)|не е намерена (?:товарителница|пратка)|операцията е изпълнена/u.test(text))
      return stop("Провери статуса и номера на първоначалната пратка.");
    const controls = elements(root,fieldSelector);
    const ids = [...text.matchAll(source)].map(m=>m[1]);
    for (const el of controls) {
      if (el.matches("input") && labels(el).some(t=>lookup.test(t)) && el.value.trim()) {
        if (!el.matches(":disabled,[readonly]")) return stop("Номерът трябва да е потвърден от Спиди.");
        ids.push(el.value.trim());
      }
    }
    if (!ids.length || ids.some(id=>id!==no)) return stop("Провери номера на изходната товарителница във формата.");
    if (!validJob(job)) return stop("Провери данните и сумата в OrderDesk.");
    const values = {name:String(job.name).trim(),phone:String(job.phone).trim(),cod:job.cod.toFixed(2)};
    if (job.type==="address") {
      if (!norm(job.address) || !norm(job.city)) return stop("Липсва пълен адрес в OrderDesk.");
      values.address = job.address;
      values.city = job.city;
    } else {
      if (!/^\d{1,12}$/.test(String(job.officeId || ""))) return stop("Провери кода на офиса или автомата в OrderDesk.");
      values.officeId = String(job.officeId);
    }
    const targets = controls.filter(input).map(el=>identify(el,root)).filter(Boolean);
    const plan = [], problems = [];
    if (!targets.some(t=>t.key==="name") || !targets.some(t=>t.key==="phone"))
      return stop("Не разпознавам еднозначно името и телефона на новия получател. Попълни ги ръчно.");
    if (otherMoney.test(text) || targets.some(t=>otherMoney.test(t.tag)))
      return stop("Формата показва друга валута. Провери сумата в евро.");
    const lines = root.innerText.split(/\n/).map(norm);
    for (const line of lines) {
      const displayed = line.match(/^(?:наложен платеж|н\.?\s*п\.?|cod)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:€|eur|евро)?$/u);
      if (displayed && !equivalent("cod",displayed[1],values.cod))
        return stop("Показаният наложен платеж се различава от сумата в OrderDesk.");
    }
    const currencies = controls.filter(el=>el.matches("select") &&
      labels(el).some(tag=>/валута/u.test(tag))).map(el=>norm(el.selectedOptions[0]?.textContent || el.value));
    if (currencies.some(c=>c && !euro.test(c))) return stop("Провери избраната валута в MySpeedy.");
    for (const {key,el,tag} of targets) {
      if (targets.filter(t=>t.key===key).length!==1) return stop("Има повече от едно поле „"+names[key]+"“.");
      if (!(key in values)) {
        if (key==="city" && job.city && equivalent(key,el.value,job.city)) continue;
        if (el.value.trim()) return stop("Провери вида на доставката и мястото на получаване.");
        continue;
      }
      const value = values[key];
      if (el.value.trim()) {
        if (!equivalent(key,el.value.trim(),value)) return stop("Разлика в поле „"+names[key]+"“. Провери данните преди промяна.");
        continue;
      }
      if (!writable(el)) continue;
      if (key==="cod" && !euro.test(tag) && !currencies.some(c=>euro.test(c))) continue;
      if (key==="officeId" && ((job.type==="automat" && !tag.includes("автомат")) ||
          (job.type==="office" && !tag.includes("офис")))) continue;
      if ((el.maxLength>=0 && value.length>el.maxLength) || /[\r\n]/.test(value)) return stop("Провери дължината на поле „"+names[key]+"“.");
      if (el.type==="number" && key!=="cod" && key!=="officeId") continue;
      const probe = el.cloneNode(false);
      probe.value = value;
      if (probe.value!==value || !probe.validity.valid) continue;
      plan.push({key,el,value});
    }
    for (const key of Object.keys(values)) if (!plan.some(t=>t.key===key) &&
        !targets.some(t=>t.key===key && equivalent(key,t.el.value,values[key]))) problems.push("Провери ръчно поле „"+names[key]+"“.");
    const details = {};
    for (const [k,re] of [
      ["price",/^(?:цена|такса|доплащане) (?:за|на) (?:преизпращане|пренасочване)(?:то)?\s*:\s*(\d{1,5}(?:[.,]\d{1,2})?\s*(?:€|eur|евро))$/u],
      ["payer",/^платец(?: на (?:доставка(?:та)?|куриерската услуга|к\.у\.))?\s*:\s*(подател|получател|трета страна)$/u]
    ]) {
      const matches = lines.map(l=>l.match(re)?.[1]).filter(Boolean);
      if (matches.length===1) details[k] = matches[0];
    }
    return {ready:plan.length>0,reason:plan.length ? "Провери получателя, мястото, наложения платеж, цената и платеца." :
      "Провери попълнените данни в MySpeedy. Потвърди само при съвпадение.",fields:plan.map(t=>names[t.key]),
      canSearch:false,plan,problems,...details};
  }
  function inspect(job) {
    const {plan,filter,...result} = context(job);
    return result;
  }
  function write(el,value,searchOnly=false) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,"value").set.call(el,value);
    el.dispatchEvent(new Event("input",{bubbles:true}));
    if (!visible(el)) return false;
    if (!searchOnly) el.dispatchEvent(new Event("change",{bubbles:true}));
    return visible(el) && el.value===value && el.validity.valid;
  }
  function search(job) {
    const c = context(job);
    if (!c.canSearch) return {ok:false,message:"Избери списъка и провери полето за товарителница."};
    const ok = c.filter.value === String(job.trackingNo) || write(c.filter,String(job.trackingNo));
    return {ok,message:ok ? "Номерът е въведен. Натисни „Търси“ в MySpeedy." : "Провери номера ръчно."};
  }
  function fill(job) {
    const original = context(job);
    if (!original.ready) return {ok:false,message:original.reason};
    const changed = {ok:false,message:"Формата се промени. Спирам попълването. Провери всички полета."};
    for (const item of original.plan) {
      // A lookup/change handler can replace the rest of the form synchronously.
      const current = context(job);
      if (!current.ready || !current.plan.some(t=>t.el===item.el && t.key===item.key && t.value===item.value) ||
          !write(item.el,item.value,item.searchOnly)) return changed;
    }
    const final = context(job);
    if (!final.plan || final.plan.length || original.plan.some(t=>!visible(t.el) || !equivalent(t.key,t.el.value,t.value))) return changed;
    return {ok:true,message:["Попълних "+original.fields.join(", ")+".",...final.problems,"Провери цената и платеца преди потвърждение."].join(" ")};
  }
  globalThis.odSpeedyForm = Object.freeze({inspect,fill,search});
})();
