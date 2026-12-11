import {get} from './api.js';
import {action,box,button,heading,item,list,p,select} from './dom.js';

function deviceLabel(device) {
  return device.firmware+' 固件 · '+device.charge+'% 电量';
}

export async function room(host,id,events) {
  const work=await get('room/'+id,{signal:events.signal});
  if(events.signal.aborted) return;
  const detail=box();
  const history=button('办理流水',()=>events.open('timeline',id),{class:'secondary'});
  const label=heading(2,work.desk,{'data-room':id,'data-revision':work.revision});
  if(work.state==='held') {
    const {trial}=await import('./trial.js');
    if(events.signal.aborted) return;
    host.replaceChildren(label,action(history),detail);
    await trial(detail,work,events);
    return;
  }
  let local;
  const field=select('scenario',work.scenarios.map(row=>({...row,disabled:!row.supported})),refresh);
  field.value=work.scenarios.find(row=>row.supported).id;
  async function refresh() {
    local?.abort();
    local=new AbortController();
    const signal=AbortSignal.any([events.signal,local.signal]);
    const scenario=field.value;
    detail.textContent='正在核对可用样机…';
    try {
      const devices=await get('room/'+id+'/devices?'+new URLSearchParams({scenario}),{signal});
      if(signal.aborted) return;
      const cards=devices.map(row=>item(
        heading(3,row.title),p(deviceLabel(row),{class:'hint'}),
        p(row.ready?'可领取':row.reasons.join('、'),{'data-fit':row.id}),
        action(button('领取样机',()=>events.dispatch(id,'choose',{device:row.id,scenario,revision:work.revision}),
          {'data-device':row.id,disabled:!row.ready})),
      ));
      detail.replaceChildren(heading(3,'可选样机'),list(cards));
    } catch(error) {
      if(!signal.aborted) detail.textContent=error.message;
    }
  }
  host.replaceChildren(label,box(heading(3,'体验任务'),field),action(history),detail);
  await refresh();
}
