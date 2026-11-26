// one function that takes the parsed body and returns either an error message or nothingone function that takes the parsed body and returns either an error message or nothing

const { promiseHooks } = require("node:v8");
const KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;
// //THIS is how we are handling incoming request
// function readBody(req,limit) {
//     return new promiseHooks((resolve,reject)=>{
//         const chunks=[];//pieces collected so far
//         let size=0;//total bytes seen
//         let done=false;//ONCE GIVEN UP
        
//         req.on('data',(chunk)=>{
//             if(done) return;
//             size += chunk.length;
//             if(size>limit){
//                 done=true;
//                 reject(new Error('body too large toji!'));
//                 return ;
//             }
//             chunks.push(chunk);
//         })
//         req.on('end', () => { if (!done) resolve(Buffer.concat(chunks).toString('utf8')); });
//     req.on('error', (e) => { if (!done) reject(e); });
//     })
// }

function validateKey(key) {
  if (typeof key !== 'string') return 'key must be a string';          // catches missing key, numbers, objects
  if (!KEY_PATTERN.test(key)) return 'key must be 1-64 characters: letters, digits, - _ . :';
  return null;                                                         // null means "no problem found"
}

module.exports = { validateKey };