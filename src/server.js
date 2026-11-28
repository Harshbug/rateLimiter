const http = require('node:http');
const config = require('./config')

const { consume } = require('./stores/memory');
const { validateKey } = require('./validate');

const MAX_BODY_BYTES = 1024;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new Error)('BODY_TOO_LARGE');
        return;
      }
      chunks.push(chunk);
    })
    req.on('end', () => {
      if (!done) resolve(Buffer.concat(chunks).toString('utf8'));
    })
    req.on('error', (e) => { if (!done) reject(e); });
  })
}

async function handleCheck(req,res) {
  let raw;
  try {
    raw=await readBody(req,MAX_BODY_BYTES);
  } catch (err) {
    if(err.message === 'BODY_TOO_LARGE'){
       return send(res, 413, { error: 'body too large' }, { Connection: 'close' });
    }
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return send(res, 400, { error: 'body must be valid JSON' });
  }

  const problem=validateKey(parsed && parsed.key);
  if(problem) return send(res,400,{error:problem});

  const result=await consume(parsed.key)

  const headers = {
    'X-RateLimit-Limit': String(config.capacity),
    'X-RateLimit-Remaining': String(result.remaining),
  };
  if (result.allowed) {
    return send(res, 200, { allowed: true, remaining: result.remaining }, headers);
  }
  headers['Retry-After'] = String(result.retryAfterSec);
  return send(res, 429,
    { allowed: false, remaining: result.remaining, retryAfterSec: result.retryAfterSec },
    headers);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/health') {
      if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' }, { Allow: 'GET' });
      return send(res, 200, { status: 'ok' });
    }
    if (req.url === '/check') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' }, { Allow: 'POST' });
      return await handleCheck(req, res);
    }
    return send(res, 404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'internal error' });
  }
});

server.listen(config.port, () => console.log(`listening on port ${config.port}`));