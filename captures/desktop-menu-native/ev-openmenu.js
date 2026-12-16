
const done = arguments[arguments.length - 1];
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  history.pushState({}, '', '/chat'); window.dispatchEvent(new PopStateEvent('popstate'));
  await sleep(1500);
  const trig = document.querySelector('[data-testid="conversation-new-button"]');
  if (!trig) { done({ ok: false, error: 'NO-TRIGGER' }); return; }
  trig.click();
  await sleep(1000);
  const items = [...document.querySelectorAll('[role="menuitem"]')].filter(e => e.getBoundingClientRect().width > 0);
  const surf = items[0] ? items[0].closest('.astryx-popover') : null;
  done({ ok: true, value: { open: !!surf, items: items.length, rect: surf ? (r => ({x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}))(surf.getBoundingClientRect()) : null } });
})().catch(e => done({ ok: false, error: String(e) }));
