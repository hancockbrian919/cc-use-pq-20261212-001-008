import {heading,item,list,p} from './dom.js';

const results={valid:'有效',missed:'无响应',quality:'信号弱',late:'超时',excluded:'区间外'};
const direction={left:'左侧在本次对照中领先',right:'右侧在本次对照中领先',tie:'两侧结果相同',
  insufficient:'有效样本不足，无法判断'};

export function displayComparison(host,data) {
  const title=heading(3,'体验对照',{'data-comparison':String(data.comparable)});
  if(!data.comparable) {
    host.replaceChildren(title,p(data.reason,{class:'problem'}));
    return;
  }
  const withdrawnNote=(data.left.withdrawnCount||data.right.withdrawnCount)
    ? p('撤回片段已排除，仅按保留部分对照',{class:'hint','data-comparison-withdrawn':true})
    : null;
  host.replaceChildren(title,
    p(direction[data.outcome],{'data-outcome':data.outcome}),
    ...(withdrawnNote?[withdrawnNote]:[]),
    p('共同纳入 '+data.common+' 条 · 双侧有效 '+data.numberOfSharedSuccesses+' 条'),
    p('有效率 '+data.rates.left+'% / '+data.rates.right+'%'),
    p('有效响应中位数 '+data.latency.left+' ms / '+data.latency.right+' ms'),
    list(data.rows.map(row=>item(heading(4,row.id+' · '+row.second+' 秒'),
      p(results[row.left]+' / '+results[row.right]),
      ...(row.lagDifference===null?[]:[p('右侧比左侧 '+row.lagDifference+' ms',{class:'hint'})])))));
}
