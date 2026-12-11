import {get} from './api.js';
import {node,action,box,button,heading,item,list,p} from './dom.js';

const properties = [
  {id:'all',title:'全部样机'},
  {id:'ready',title:'当前可领'},
  {id:'held',title:'已借出'},
  {id:'limited',title:'暂不符合任务'},
];

function information(unit) {
  const limits = [
    {
      label:'固件及序列号',
      value:[unit.firmware,unit.serial].join(' · '),
    },
    {
      label:'使用状态',
      value:unit.holder?.name??'在柜',
    },
    {
      label:'电量',
      value:unit.charge+'%',
    },
    {
      label:'可办工位任务数',
      value:unit.counters.available+' / '+unit.counters.total,
    },
  ];
  return node('dl',{class:'facts'},...limits.flatMap(({label,value})=>[
    node('dt',{},label),
    node('dd',{},value),
  ]));
}

export async function showUnits(host,signal) {
  const detail=box();
  const results=node('div',{'aria-live':'polite'});
  let scope;
  let current='all';

  async function inspect(id) {
    const request=scope;
    try {
      const view=await get('unit/'+id,{signal:request});
      if (request.aborted) return;
      const {showUnit}=await import('./unit-detail.js');
      if (!request.aborted) showUnit(detail,view);
    } catch(error) {
      if (!request.aborted) detail.textContent=error.message;
    }
  }

  let query;
  async function refresh(filter) {
    query?.abort();
    query=new AbortController();
    scope=AbortSignal.any([signal,query.signal]);
    const request=scope;
    current=filter;
    detail.replaceChildren();
    tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.filter===current)));
    try {
      const units=await get('units?'+new URLSearchParams({filter}),{signal:request});
      if (request.aborted) return;
      const rows=units.map(unit=>item(
        heading(3,unit.title),
        information(unit),
        action(button('核对工位适配',()=>inspect(unit.id),{
          class:'secondary',
          'data-unit-detail':unit.id,
        })),
      ));
      results.replaceChildren(rows.length?list(rows):p('这个状态没有样机。'));
    } catch(error) {
      if (!request.aborted) results.textContent=error.message;
    }
  }

  const tabs=properties.map(({id,title})=>button(title,()=>refresh(id),{
    class:'secondary',
    'data-filter':id,
  }));
  host.replaceChildren(
    heading(2,'样机巡检',{'data-units':true}),
    action(...tabs),
    box(results),
    detail,
  );
  await refresh(current);
}
