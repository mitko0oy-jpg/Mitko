// ConvertBuilder's own floating button „Към Плащане“ (a.next-step-popup, top right, fixed). It shows once the
// store's cart holds something – e.g. a parent opened the cart checkout and came back. On a phone it lies over the
// offers, and it always goes to the next step of the funnel (the order of one deck), whatever is picked on the page.
// So a page where the package is picked (bundle.js, the options in store.js) hides it: the order starts from the
// page's own buttons. The rule goes in <head>, because the button is outside our block (21.12.2026).
let done = false;
export function hideNextStep() {
  if (done) return;
  done = true;
  const css = document.createElement("style");
  css.textContent = "a.next-step-popup{display:none!important}";
  document.head.append(css);
}
