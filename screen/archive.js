import {get} from './api.js';
import {action,box,button,heading,item,list,node,p} from './dom.js';

export async function archive(host,signal,selected) {
  const items=await get('records',{signal});
  if(signal.aborted) return;
  const detail=box();
  let local;
  async function run(renderer) {
    local?.abort();
    local=new AbortController();
    const scope=AbortSignal.any([signal,local.signal]);
    detail.textContent='正在读取体验记录…';
    try {await renderer(scope);}
    catch(error) {if(!scope.aborted) detail.textContent=error.message;}
  }
  const inspect=code=>run(async scope=>{
    const data=await get('record/'+code,{signal:scope});
    if(scope.aborted) return;
    const {showSample}=await import('./samples.js');
    if(scope.aborted) return;
    const metrics=box();
    showSample(metrics,data.summary);
    detail.replaceChildren(heading(3,data.deviceName,{'data-record':data.code}),
      p(data.scenarioTitle+' · 固件 '+data.firmware+' · '+data.serial),
      p('签发 '+data.at),metrics,action(node('a',{href:'/api/record/'+code+'.txt',download:true},'下载体验记录')));
  });
  const visible=items.map(row=>item(heading(3,row.deviceName),p(row.scenarioTitle),
    p('签发 '+row.at,{class:'hint'}),
    action(button('查看记录',()=>inspect(row.code),{'data-detail':row.code}))));
  const select=(name,initial)=>node('select',{name},...items.map((row,i)=>node('option',
    {value:row.code,selected:i===initial},row.code+' · '+row.deviceName)));
  const left=select('left',0);
  const right=select('right',1);
  const comparison=button('比较记录',()=>run(async scope=>{
    const params=new URLSearchParams({left:left.value,right:right.value});
    const data=await get('compare?'+params,{signal:scope});
    const {displayComparison}=await import('./comparison.js');
    if(!scope.aborted) displayComparison(detail,data);
  }),{disabled:items.length<2,'data-compare':true});
  host.replaceChildren(heading(2,'体验档案',{'data-archive':true}),
    visible.length?box(list(visible)):p('暂无签发记录。'),
    ...(items.length>=2?[box(heading(3,'选择两份记录'),node('label',{},'左侧',left),
      node('label',{},'右侧',right),action(comparison))]:[]),detail);
  if(selected) await inspect(selected);
}
