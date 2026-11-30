// Ignore the tail of rapid gameplay taps when results replace the hit area.
export function guardResultActions(result, {now=()=>performance.now(), delay=1000}={}) {
 const readyAt=now()+delay;
 let freshPointer=false;
 const pointer=()=>{freshPointer=now()>=readyAt};
 const click=event=>{
  if(now()<readyAt || event.detail>0&&!freshPointer){event.preventDefault();event.stopImmediatePropagation()}
 };
 result.addEventListener('pointerdown',pointer,true);
 result.addEventListener('click',click,true);
 return ()=>{result.removeEventListener('pointerdown',pointer,true);result.removeEventListener('click',click,true)};
}
