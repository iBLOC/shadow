
const done = arguments[arguments.length - 1];
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  history.pushState({}, '', '/models'); window.dispatchEvent(new PopStateEvent('popstate'));
  await sleep(1500);
  const main = document.querySelector('main.flex-1');
  if (main) main.scrollTop = 260;
  await sleep(700);
  done({ ok: true, value: { path: location.pathname, scrollTop: main ? main.scrollTop : null, scrollH: main ? main.scrollHeight : null, clientH: main ? main.clientHeight : null } });
})().catch(e => done({ ok: false, error: String(e) }));
