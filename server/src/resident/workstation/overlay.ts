/**
 * Consent and sign-up overlays are hidden (never clicked) before the computer's screenshot is taken, so the picture shows the page
 * and not a cookie wall. Nothing is accepted or rejected on anyone's behalf: the element is only hidden for the picture and put back
 * right after. When something that looks like an overlay is still on screen, the picture is marked not clean and is not used as the card.
 * The script is a plain string so no bundler helper can leak into the page.
 */
export const OVERLAY_TEXT = '(cookie|consent|privacy (choices|settings|preferences|policy)|your privacy|we value your privacy|gdpr|accept all|reject all|manage (preferences|cookies|settings)|subscribe|newsletter|sign ?in|sign ?up|log ?in|create (an |your )?(free )?account|continue with (google|apple|facebook)|turn off (your )?ad ?block|i agree|allow all)';
export const HIDE_SCRIPT = `(() => {
  const re = new RegExp(${JSON.stringify(OVERLAY_TEXT)}, 'i');
  const KNOWN = '#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,.truste_overlay,.truste_box_overlay,[id^=sp_message_container],#didomi-host,.qc-cmp2-container,#usercentrics-root,#cookie-banner,#cookie-notice,#cookieNotice,.cookie-banner,.cookie-consent,.cc-window,.cc-banner,[id*=cookie i][class*=banner i],[class*=consent i][class*=banner i],[aria-label*=cookie i],[aria-label*=consent i]';
  window.__hid = window.__hid || [];
  const vw = innerWidth, vh = innerHeight;
  const hide = (el) => { window.__hid.push([el, el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]); el.style.setProperty('display', 'none', 'important'); };
  const covered = (el) => { if (el.style.display === 'none') return false; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width * r.height > 0 ? r : false; };
  const candidates = () => {
    const out = [];
    const all = document.body ? document.body.querySelectorAll('*') : [];
    let n = 0;
    for (const el of all) {
      if (++n > 6000) break;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      const known = el.matches && el.matches(KNOWN);
      const role = el.getAttribute && (el.getAttribute('role') === 'dialog' || el.getAttribute('role') === 'alertdialog' || el.getAttribute('aria-modal') === 'true' || el.tagName === 'DIALOG');
      const fixed = cs.position === 'fixed' || cs.position === 'sticky';
      if (!known && !role && !fixed) continue;
      const r = covered(el); if (!r) continue;
      const text = (el.innerText || '').slice(0, 2500);
      const big = r.width * r.height >= 0.08 * vw * vh || (r.bottom >= vh - 6 && r.width >= 0.6 * vw && r.height >= 40) || (r.top <= 6 && r.width >= 0.6 * vw && r.height >= 60 && /cookie|consent|privacy/i.test(text));
      if (el.tagName === 'IFRAME' && fixed && r.width * r.height >= 0.2 * vw * vh) { out.push(el); continue; }
      if (known) { out.push(el); continue; }
      if ((role || (fixed && big)) && re.test(text) && text.length < 2500) out.push(el);
    }
    return out.filter((el) => !out.some((o) => o !== el && o.contains(el)));
  };
  let hidden = 0;
  for (let pass = 0; pass < 3; pass++) { const c = candidates(); if (!c.length) break; for (const el of c) { hide(el); hidden++; } }
  const left = candidates().length;
  return { hidden, left };
})()`;
export const RESTORE_SCRIPT = `(() => { for (const [el, v, p] of (window.__hid || []).reverse()) { if (v) el.style.setProperty('display', v, p); else el.style.removeProperty('display'); } window.__hid = []; return true; })()`;
