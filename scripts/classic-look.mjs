// The checks written for the cases and files pages before the look of 26 December 2026 go on checking that look: it stays
// in the app, chosen in «المظهر والحركة». The new one has its own check (verify-desk-ui.mjs).
export function classicLook(browser){
 const make=browser.newContext.bind(browser);
 browser.newContext=async options=>{const context=await make(options);await context.addInitScript(()=>{window.__mawatheeqLook='classic'});return context};
 return browser;
}
