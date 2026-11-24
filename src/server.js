const http = require('node:http');
const config = require('./config');
const { consume } = require('./stores/memory');
const { validateKey } = require('./validate');

const port =3000;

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

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

server.listen(port,()=>{
    console.log(`The server is listening at the ${port}`)
})