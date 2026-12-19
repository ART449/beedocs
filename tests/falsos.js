// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Servidores falsos locales (node:http) que imitan Ollama, Gemini, OpenAI, Anthropic
// e INBEEBOX. Las pruebas NUNCA le pegan a la red real.
'use strict';

const http = require('node:http');

function escuchar(manejador) {
  const llamadas = [];
  const srv = http.createServer((req, res) => {
    let t = '';
    req.on('data', c => { t += c; });
    req.on('end', () => {
      let cuerpo = null; try { cuerpo = t ? JSON.parse(t) : null; } catch { cuerpo = t; }
      const ll = { metodo: req.method, url: req.url, headers: req.headers, cuerpo };
      llamadas.push(ll);
      const [status, out] = manejador(ll);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({
    srv, llamadas, url: `http://127.0.0.1:${srv.address().port}`,
    cerrar: () => new Promise(r => { srv.closeAllConnections?.(); srv.close(r); }),
  })));
}

// `guion` es una cola de textos que el "modelo" contesta en orden (o una función).
function siguiente(guion, ll) {
  if (typeof guion === 'function') return guion(ll);
  return guion.length ? guion.shift() : '{"respuesta":"(fin del guion)"}';
}

const falsoOllama = (guion = [], modelos = ['qwen2.5:7b', 'llama3:8b']) => escuchar(ll => {
  if (ll.url === '/api/tags') return [200, { models: modelos.map(name => ({ name })) }];
  if (ll.url === '/api/chat') return [200, { message: { role: 'assistant', content: siguiente(guion, ll) } }];
  return [404, { error: 'no' }];
});

const falsoGemini = (llave, guion = []) => escuchar(ll => {
  if (ll.headers['x-goog-api-key'] !== llave) return [401, { error: { message: 'API key not valid' } }];
  if (ll.url.startsWith('/v1beta/models?')) return [200, { models: [
    { name: 'models/gemini-falso-pro', supportedGenerationMethods: ['generateContent', 'countTokens'] },
    { name: 'models/embedding-falso', supportedGenerationMethods: ['embedContent'] },
  ] }];
  const m = ll.url.match(/^\/v1beta\/models\/([^:]+):generateContent$/);
  if (m) return [200, { candidates: [{ content: { role: 'model', parts: [{ text: siguiente(guion, ll) }] } }] }];
  return [404, { error: { message: 'no' } }];
});

const falsoOpenAI = (llave, guion = []) => escuchar(ll => {
  if (ll.headers.authorization !== `Bearer ${llave}`) return [401, { error: { message: 'Incorrect API key' } }];
  if (ll.url === '/v1/models') return [200, { data: [{ id: 'falso-chat-1' }, { id: 'falso-chat-2' }] }];
  if (ll.url === '/v1/chat/completions') return [200, { choices: [{ message: { role: 'assistant', content: siguiente(guion, ll) } }] }];
  return [404, { error: { message: 'no' } }];
});

const falsoAnthropic = (llave, guion = []) => escuchar(ll => {
  if (ll.headers['x-api-key'] !== llave || ll.headers['anthropic-version'] !== '2023-06-01') return [401, { error: { message: 'invalid x-api-key' } }];
  if (ll.url.startsWith('/v1/models')) return [200, { data: [{ id: 'falso-anthropic-1' }], has_more: false }];
  if (ll.url === '/v1/messages') return [200, { content: [{ type: 'text', text: siguiente(guion, ll) }] }];
  return [404, { error: { message: 'no' } }];
});

const falsoInbeebox = llave => escuchar(ll => {
  if (ll.headers['x-agent-key'] !== llave) return [401, { error: 'bad key' }];
  if (ll.url === '/channels') return [200, [{ name: 'ops' }, { name: 'memo' }]];
  if (/^\/channels\/[^/]+\/messages\?limit=\d+$/.test(ll.url)) return [200, [{ sender: 'MEMO', content: 'listo' }]];
  if (/^\/channels\/[^/]+\/messages$/.test(ll.url) && ll.metodo === 'POST') return [200, { id: 1, ok: true }];
  return [404, { error: 'no' }];
});

module.exports = { escuchar, falsoOllama, falsoGemini, falsoOpenAI, falsoAnthropic, falsoInbeebox };
