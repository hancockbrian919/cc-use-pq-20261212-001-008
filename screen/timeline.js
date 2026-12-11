import {get} from './api.js';
import {action,box,button,heading,item,list,p} from './dom.js';
const labels={choose:'领取样机',window:'调整采样区间',cancel:'归还样机',sign:'签发体验记录'};

export async function timeline(host,id,signal,back) {
  const data=await get('room/'+id+'/timeline',{signal});
  if(signal.aborted) return;
  const rows=data.map(row=>item(
    heading(3,labels[row.kind]),p(row.at,{class:'hint'}),
    p([row.old,row.device,row.record].filter(Boolean).join(' · ')),
  ));
  host.replaceChildren(heading(2,'体验位流水',{'data-timeline':id}),
    box(rows.length?list(rows):p('暂无办理记录。')),action(button('返回体验位',back)));
}
