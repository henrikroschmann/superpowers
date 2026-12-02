import { realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";

// Native realpath resolves Windows drive spelling, short paths and junctions.
// If spelling still differs, compare actual filesystem identity, never
// lowercase arbitrary paths (Windows can have case-sensitive directories).
export function canonicalPath(value) {
  if(typeof value !== "string" || !isAbsolute(value)) return null;
  try { return realpathSync.native(value); } catch { return null; }
}
export function samePath(a,b) {
  const x=canonicalPath(a), y=canonicalPath(b);
  if(!x||!y)return false;
  if(x===y)return true;
  if(process.platform!=="win32")return false;
  try {
    const s=statSync(x,{bigint:true}),t=statSync(y,{bigint:true});
    return s.ino!==0n&&s.dev===t.dev&&s.ino===t.ino;
  } catch { return false; }
}
