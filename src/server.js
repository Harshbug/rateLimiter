const http = require('node:http');
const config = require('./config');
const { consume } = require('./stores/memory');
const { validateKey } = require('./validate');

const port =3000;

const MAX_BODY_BYTES = 1024 //it will reject body size greater than 1kb

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}
//THIS is how we are handling incoming request
function readBody(req,limit) {
    return new promiseHooks((resolve,reject)=>{
        const chunks=[];//pieces collected so far
        let size=0;//total bytes seen
        let done=false;//ONCE GIVEN UP
        
        req.on('data',(chunk)=>{
            if(done) return;
            size += chunk.length;
            if(size>limit){
                done=true;
                reject(new Error('body too large toji!'));
                return ;
            }
            chunks.push(chunk);
        })
        req.on('end', () => { if (!done) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', (e) => { if (!done) reject(e); });
    })
}

async function handleCheck(req, res) {
  let raw;
  try {
    raw = await readBody(req, MAX_BODY_BYTES);                 // wait for the whole body, safely
  } catch (err) {
    if (err.message === 'BODY_TOO_LARGE') {
      return send(res, 413, { error: 'body too large' }, { Connection: 'close' });
    }
    throw err;                                                 // anything else: let the outer catch answer 500
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);                                  // text -> object; throws on bad JSON
  } catch {
    return send(res, 400, { error: 'body must be valid JSON' });
  }

  const problem = validateKey(parsed && parsed.key);           // "parsed &&" guards against the body being null
  if (problem) return send(res, 400, { error: problem });      // rejected before touching the limiter

  const result = await consume(parsed.key);

  const headers = {
    'X-RateLimit-Limit': String(config.capacity),              // header values must be strings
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
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' }, { Allow: 'POST' });{
        //
      }
      return;
    }
    return send(res, 404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'internal error' });
  }
});



server.listen(port,()=>{
    console.log(`The server is listening at the ${port}`)
})