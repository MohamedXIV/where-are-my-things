/** Single-owner gate. Writes never queue; refresh signals collapse into one follow-up. */
export function createCoalescedRefresh(){
 let busy=false,requested=false;
 return {
  get busy(){return busy;},
  acquire(kind:'write'|'refresh'){
   if(busy){if(kind==='refresh')requested=true;return false;}
   busy=true;return true;
  },
  /** Only the holder calls this; keep ownership through a pending refresh pass. */
  consumeRefresh(){const next=requested;requested=false;return next;},
  /** Release the holder and return a queued refresh if one arrived. */
  release(){busy=false;const next=requested;requested=false;return next;},
 };
}
