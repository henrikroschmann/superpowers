
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function impactLimits({direction="both",maxDepth=2,maxResults=20,budget=2000,includeEvidence=true}={}){
  if(!["forward","reverse","both"].includes(direction)||!integer(maxDepth,1,4)||!integer(maxResults,1,100)||!integer(budget,256,4000)||typeof includeEvidence!=="boolean")return null;
  return {direction,maxDepth,maxResults,budget,includeEvidence};
}
export function discoveryLimits({maxResults=10,budget=1200}={}){
  return integer(maxResults,1,30)&&integer(budget,256,2000)?{maxResults,budget}:null;
}
