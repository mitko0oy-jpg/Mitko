// A predictive review is not a sales result. Fail closed when the check is incomplete.
export const checks = {
  hook: "Има ли конкретна причина да спреш още при първия поглед?",
  product: "Веднага ли се разбира какъв е продуктът и за какво служи?",
  value: "Показва ли се конкретна полза или проверима демонстрация?",
  mobile: "Ясен ли е водещият образ и четат ли се думите на телефон?",
  distinctive: "Има ли собствена сцена и действие, които отличават тази реклама от шаблонна продуктова снимка?",
  action: "Разбира ли се следващата стъпка от изображението, текста или бутона на рекламата?",
};
export const rubric = {
  type: "object",
  properties: Object.fromEntries(Object.entries(checks).map(([k, v]) => [k, { type: "integer", minimum: 0, maximum: 2, description: v }])),
  required: Object.keys(checks),
};
export function qualityResult(r: any) {
  const keys = Object.keys(checks) as (keyof typeof checks)[];
  const complete = r && Array.isArray(r.problems) && keys.every(k => [0,1,2].includes(r.ratings?.[k])) &&
    [r.text_ok,r.product_ok,r.rules_ok].every(x => typeof x === "boolean") &&
    Number.isInteger(r.score) && r.score >= 1 && r.score <= 10;
  if (!complete) return { verdict: "review", problems: ["Непълна проверка. Нужен е преглед."], score: null };
  const ratings = Object.fromEntries(keys.map(k => [k, r.ratings[k]]));
  const sum = keys.reduce((s,k) => s + ratings[k], 0);
  const problems = (Array.isArray(r.problems) ? r.problems : []).map((p: any) => String(p).slice(0, 180)).slice(0, 6);
  for (const k of keys) if (!ratings[k]) problems.push(checks[k]);
  if (!r.text_ok) problems.push("Провери надписа.");
  if (!r.product_ok) problems.push("Провери продукта и опаковката.");
  if (!r.rules_ok) problems.push("Провери обещанията в рекламата.");
  if (r.score < 7 || sum < 9) problems.push("Визията е слаба. Покажи конкретна ситуация и ясна причина за покупка.");
  return {
    score: r.score, ratings, sum, text_seen: String(r.text_seen || "").slice(0,300),
    text_ok: r.text_ok, product_ok: r.product_ok, rules_ok: r.rules_ok,
    problems, fix: String(r.fix || "").slice(0, 600), verdict: problems.length ? "retry" : "ok", at: new Date().toISOString(),
  };
}
