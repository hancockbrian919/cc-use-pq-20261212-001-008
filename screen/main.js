import {get,operate,ServiceError} from './api.js';
import {action,box,button,heading,p} from './dom.js';

const overview=document.querySelector('#rooms');
const workspace=document.querySelector('#work');
const status=document.querySelector('#status');
let active;
let pending;
let sending=false;

async function lobby() {
  const rooms=await get('rooms');
  overview.replaceChildren(...rooms.map(row=>box(
    heading(3,row.title),
    p(row.state==='held'?'体验中':'可办理',{'data-room-state':row.id}),
    action(button('打开体验位',()=>open('room',row.id),{'data-open':row.id})),
  )));
}

function notice(message,error=false) {
  status.textContent=message;
  status.classList.toggle('problem',error);
}

async function open(view,id) {
  active?.abort();
  active=new AbortController();
  const {signal}=active;
  workspace.hidden=false;
  workspace.textContent='正在打开…';
  try {
    if(view==='room') {
      const {room}=await import('./room.js');
      if(!signal.aborted) await room(workspace,id,{signal,dispatch,open});
    } else if(view==='inventory') {
      const {showUnits}=await import('./unit-index.js');
      if (!signal.aborted) await showUnits(workspace,signal);
    } else if(view==='archive') {
      const {archive}=await import('./archive.js');
      if(!signal.aborted) await archive(workspace,signal,id);
    } else {
      const {timeline}=await import('./timeline.js');
      if(!signal.aborted) await timeline(workspace,id,signal,()=>open('room',id));
    }
  } catch(error) {
    if(!signal.aborted) workspace.textContent=error.message;
  }
}

function dispatch(room,kind,input) {
  if(pending||sending) return;
  pending={room,kind,input,key:crypto.randomUUID(),signal:active.signal};
  return settle();
}
async function settle() {
  if(sending||!pending) return;
  sending=true;
  const operation=pending;
  notice('正在办理…');
  let response;
  try {
    response=await operate(operation.room,operation.kind,operation.key,operation.input);
  } catch(error) {
    if(error instanceof ServiceError && error.status<500) {
      pending=null;
      notice([error.message,...(error.details?.reasons??[])].join(' '),true);
      if(error.code==='stale') status.append(' ',button('读取当前版',()=>open('room',operation.room)));
    } else {
      notice('办理回执暂未收到。',true);
      status.append(' ',button('重新确认',settle));
    }
    return;
  } finally {
    sending=false;
  }
  pending=null;
  notice(response.reused?'已取回原回执。':'办理成功。');
  try {
    await lobby();
    if(!operation.signal.aborted) await open(response.record?'archive':'room',response.record||operation.room);
  } catch(error) {
    notice('已办理。界面读取失败，请重新打开体验位。',true);
  }
}
document.querySelector('#archive').addEventListener('click',()=>open('archive'));
document.querySelector('#inventory').addEventListener('click',()=>open('inventory'));
lobby().catch(error=>notice(error.message,true));
