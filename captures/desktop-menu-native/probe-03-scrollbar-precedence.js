
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const style = document.createElement('style');
  style.id = 'probe-scrollbar-exp';
  style.textContent = [
    '.px-a{width:60px;height:60px;overflow:scroll;scrollbar-width:thin;scrollbar-color:rgb(255,0,0) rgb(0,0,255)}',
    '.px-b{width:60px;height:60px;overflow:scroll;scrollbar-color:rgb(255,0,0) rgb(0,0,255)}',
    '.px-c{width:60px;height:60px;overflow:scroll}',
    '.px-c::-webkit-scrollbar{width:20px;background:rgb(0,255,0)}',
    '.px-c::-webkit-scrollbar-thumb{background:rgb(255,0,0)}',
    '.px-d{width:60px;height:60px;overflow:scroll;scrollbar-width:thin}',
    '.px-d::-webkit-scrollbar{width:20px;background:rgb(0,255,0)}',
    '.px-d::-webkit-scrollbar-thumb{background:rgb(255,0,0)}',
    '.px-e{width:60px;height:60px;overflow:scroll;scrollbar-width:auto}',
  ].join('\n');
  document.head.appendChild(style);
  const host = document.createElement('div');
  host.id = 'probe-scrollbar-host';
  host.style.cssText = 'position:fixed;left:-500px;top:0;';
  host.innerHTML = '<div class="px-a">'+'x'.repeat(400)+'</div><div class="px-b">'+'x'.repeat(400)+'</div><div class="px-c">'+'x'.repeat(400)+'</div><div class="px-d">'+'x'.repeat(400)+'</div><div class="px-e">'+'x'.repeat(400)+'</div>';
  document.body.appendChild(host);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const measure = (sel) => {
    const e = host.querySelector(sel);
    const s = getComputedStyle(e);
    return { gutter: e.offsetWidth - e.clientWidth, scrollbarWidth: s.scrollbarWidth, scrollbarColor: s.scrollbarColor };
  };
  out.px_a_standard_thin = measure('.px-a');
  out.px_b_standard_color_only = measure('.px-b');
  out.px_c_webkit_only = measure('.px-c');
  out.px_d_webkit_plus_standard = measure('.px-d');
  out.px_e_standard_auto = measure('.px-e');
  out.ua = navigator.userAgent;
  out.webviewVersion = (window.chrome && window.chrome.runtime) ? 'has-chrome-runtime' : 'no-chrome-runtime';
  host.remove();
  style.remove();
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
