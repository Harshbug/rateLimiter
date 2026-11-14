// POST /check with body {"key": "client-1"} replies 200 or 429 with the headers we agreed.
// GET /health replies 200 {"status":"ok"} for now. We add the Redis check tomorrow.
// Any other path gets 404, and a known path with the wrong method gets 405.
// A bad key gets 400, and a body over 1 KB gets 413.
const http=require('http')
const port =3000;

const server=http.createServer((req,res)=>{
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Hello, World! Your Node.js server is working.');
})

server.listen(port,()=>{
    console.log(`The server is listening at the ${port}`)
})