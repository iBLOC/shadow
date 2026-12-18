import http from 'node:http';

const port = Number(process.argv[2] || 8110);

// 「一段 OpenUI Lang 程序」——正文得够长、长到会换行
// ⇒ ⇒ 才能看出圆角是否被拉成大椭圆。
const program = [
  'root = AgentStatusIndicator("影", "thinking",',
  '"这一轮的正文要够长，长到会在气泡里换行 ——',
  '这样才能看出圆角是否被拉成了大椭圆，',
  '以及边线是否穿过正文。")',
].join('\n');

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    console.log(new Date().toISOString(), req.method, req.url, 'bodyLen=' + body.length);
    if (req.url.includes('/models')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        object: 'list',
        data: [{ id: 'mock-openui-model', object: 'model', owned_by: 'local-mock' }],
      }));
      return;
    }
    let isStream = false;
    try { isStream = !!(JSON.parse(body || '{}').stream); } catch (e) { isStream = false; }
    if (isStream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const c1 = { id: '1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: program }, finish_reason: null }] };
      res.write('data: ' + JSON.stringify(c1) + '\n\n');
      const c2 = { id: '1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] };
      res.write('data: ' + JSON.stringify(c2) + '\n\n');
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      id: 'mock-1',
      object: 'chat.completion',
      model: 'mock-openui-model',
      choices: [{ index: 0, message: { role: 'assistant', content: program }, finish_reason: 'stop' }],
    }));
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log('openui mock listening on 127.0.0.1:' + port);
});
