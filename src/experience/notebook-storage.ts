import {notebookKey,notebookText,readNotebook} from '../model/research-export.js';
import type {Entry} from '../model/research-export.js';
import type {Simulation} from '../model/moisture.js';

type Snapshot={raw:string|null;entries:Entry[];warning:boolean};
export const notebookConflict='Notebook changed in another tab. Retry storage to review the latest history. Your draft is still open.';

// localStorage serializes individual operations. It does not expose compare-and-swap.
export function notebookStorage(sim:Simulation) {
  const read=():Snapshot=>{
    const raw=localStorage.getItem(notebookKey);
    const {entries,warning}=readNotebook(raw,sim);
    return {raw,entries,warning};
  };
  function write(reviewed:Snapshot,entries:Entry[]) {
    if(entries.length>40)throw new Error('Notebook is full. Your draft is kept only in this open tab.');
    const next=notebookText(entries);
    if(localStorage.getItem(notebookKey)!==reviewed.raw)throw new Error(notebookConflict);
    localStorage.setItem(notebookKey,next);
    return {raw:next,entries,warning:false};
  }
  function latest(reviewed:Snapshot,addition:boolean):Snapshot {
    const current=read();
    if(current.warning)throw new Error('Notebook needs review. Stored data was preserved. Export recovery before replacing damaged history.');
    if(current.raw===reviewed.raw)return current;
    if(addition&&reviewed.entries.every(original=>current.entries.some(entry=>
      entry.id===original.id&&JSON.stringify(entry)===JSON.stringify(original))))return current;
    throw new Error(notebookConflict);
  }
  return {read,write,latest};
}
