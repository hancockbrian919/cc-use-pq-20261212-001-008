import {heading,item,list,p,box,node} from './dom.js';

function status(entry) {
  if (entry.available) return '可办理';
  if (entry.support) return '工位适配，当前被借用';
  return entry.reasons.join('、');
}

function meter(unit) {
  const available=unit.counters.available;
  const total=unit.counters.total;
  return node('div',{class:'inspection-meter'},
    p('当前可办 '+available+' 项 · 物理适配 '+unit.counters.supported+' 项'),
    node('progress',{value:available,max:total,'aria-label':'可办理体验'}),
  );
}

export function showUnit(host,unit) {
  const desks=unit.stations.map(desk=>{
    const tasks=desk.checks.map(entry=>item(
      heading(4,entry.title),
      p(status(entry),{'data-check':entry.id,class:entry.available?'hint':'problem'}),
      p('任务最低电量 '+entry.chargeRequired+'%',{class:'hint'}),
    ));
    return box(
      heading(3,desk.name),
      p('佩戴范围参考 '+desk.fit),
      list(tasks),
    );
  });

  const [low,high]=unit.range;
  host.replaceChildren(
    heading(2,unit.title,{'data-unit':unit.id}),
    p('佩戴范围 '+low+' 至 '+high),
    p(unit.holder?'当前在 '+unit.holder.name+' 试用':'目前在柜'),
    meter(unit),
    node('div',{class:'inspection-layout'},...desks),
  );
}
