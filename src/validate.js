// one function that takes the parsed body and returns either an error message or nothingone function that takes the parsed body and returns either an error message or nothing

const { promiseHooks } = require("node:v8");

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