import {heading,item,list,p} from './dom.js';

export const outcomes={valid:'有效',missed:'无响应',quality:'信号弱',late:'响应超时'};
export function showSample(host,data) {
  host.replaceChildren(heading(3,'采样结果',{'data-evidence':String(data.sufficient)}),
    p('纳入 '+data.considered+' 条 · 覆盖 '+data.coverage+'%'),
    p(data.sufficient?'满足签发条件':'请扩大采样范围或重新试用。',{class:data.sufficient?'hint':'problem'}),
    p('有效 '+data.counts.valid+' · 无响应 '+data.counts.missed+' · 信号弱 '+data.counts.quality+
      ' · 超时 '+data.counts.late),
    heading(4,'分段表现'),
    list(data.bands.map(row=>item(p(row.from+'–'+row.through+' 秒 · '+row.valid+' / '+row.considered+' 条有效'),
      p(row.medianLatency===null?'暂无有效响应':'有效响应中位数 '+row.medianLatency+' ms',{class:'hint'})))),
    heading(4,'逐条采样'),
    list(data.included.map(row=>item(p(row.id+' · '+row.second+' 秒 · '+outcomes[row.result]),
      p('响应 '+row.response+' ms · 信号 '+row.quality,{class:'hint'})))));
}
