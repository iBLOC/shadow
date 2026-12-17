// 抓探针页的 console / 异常（为什么要它：React 挂载失败时页面**静悄悄**是空的）
const CDP = process.env.CDP_PORT || '9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function connect() {
  const r = await fetch('http://127.0.0.1:' + CDP + '/json/list');
  const j = await r.json();
  const page = j.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0; const pending = new Map(); const logs = [];
  ws.addEventListener('message', (ev) => {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      logs.push({ type: msg.params.type, text: (msg.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' ').slice(0, 400) });
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push({ type: 'exception', text: (d.exception && (d.exception.description || d.exception.value)) || d.text });
    }
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
  return { send, close: () => ws.close(), logs };
}
const main = async () => {
  const { send, close, logs } = await connect();
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.reload', { ignoreCache: true });
  await sleep(3500);
  const r = await send('Runtime.evaluate', { expression: "document.getElementById('root').innerHTML.slice(0,300)", returnByValue: true });
  console.log(JSON.stringify({ rootHtml: r.result.value, logs }, null, 2));
  close(); process.exit(0);
};
main().catch(e => { console.log('ERR ' + String(e)); process.exit(3); });
