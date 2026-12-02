
import { ProviderError } from "./diagnostics.mjs";

// FIFO, one active provider operation, bounded waiting. Cancellation removes
// a waiting operation immediately. A granted slot must always be released.
export function createRequestQueue(maxPending=6){
  let active=false;
  const waiting=[];
  function grant(entry){
    active=true;
    entry.signal?.removeEventListener("abort",entry.abort);
    let released=false;
    entry.resolve(()=>{
      if(released)return;
      released=true;active=false;
      while(waiting.length){
        const next=waiting.shift();
        if(next.signal?.aborted){next.abort();continue;}
        grant(next);break;
      }
    });
  }
  return {acquire(signal){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(new ProviderError("cancelled"));return;}
      if(active&&waiting.length>=maxPending){reject(new ProviderError("queue_full"));return;}
      const entry={resolve,reject,signal,abort:()=>{
        const index=waiting.indexOf(entry);if(index>=0)waiting.splice(index,1);
        signal?.removeEventListener("abort",entry.abort);
        reject(new ProviderError("cancelled"));
      }};
      if(!active){grant(entry);return;}
      waiting.push(entry);signal?.addEventListener("abort",entry.abort,{once:true});
      if(signal?.aborted)entry.abort();
    });
  }};
}
