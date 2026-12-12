import {availableScenarios,suggestions} from '../devices/catalog.js';
import {adjust,attempt,choose,ensure,requireDesk,requireHeld,requireScenario,requireUnit,versionIs} from '../trials/rules.js';
import {compare,indexRecord,present,print,sign} from '../trials/records.js';
import {bands} from '../trials/analysis.js';
import {openStore} from './store.js';
import {deviceIndex,unitOverview} from '../devices/inspection.js';

function clear(trial) {
  return {...trial,state:'idle',scenario:null,device:null,window:null};
}

export function experience(path,clock=()=>new Date()) {
  const store=openStore(path);
  const occupied=except=>new Set(store.all().filter(row=>row.state==='held'&&row.id!==except).map(row=>row.device));

  function rooms() {
    return store.all().map(({id,state,revision,lastCode})=>{
      const desk=requireDesk(id);
      return {id,title:desk.title,state,revision,lastCode};
    });
  }
  function work(id) {
    const {history,...row}=store.group(id);
    const desk=requireDesk(id);
    return {...row,desk:desk.title,scenarios:availableScenarios(desk)};
  }
  function devices(id,scenario) {
    return suggestions(requireDesk(id),requireScenario(scenario),occupied(id));
  }
  function sample(id,input) {
    const row=store.group(id);
    const result = attempt(row,input);
    return {...result,bands:bands(requireScenario(row.scenario),result),revision:row.revision};
  }
  function dispatch(id,kind,key,input) {
    return store.mutate(id,kind,key,input,trial=>{
      versionIs(trial,input.revision);
      const at=clock().toISOString();
      let next;
      let document;
      if (kind==='choose') next=choose(trial,input,occupied(id));
      else if (kind==='window') next=adjust(trial,input);
      else if (kind==='cancel') {
        requireHeld(trial);
        next=clear(trial);
      } else {
        ensure(kind==='sign',404,'action','没有该办理动作');
        document=sign(trial,id+'-'+(trial.revision+1),at);
        next={...clear(trial),lastCode:document.code};
      }
      const history=[...trial.history,{kind,at,old:trial.device,device:next.device,record:document?.code??null}];
      return {next:{...next,history,revision:trial.revision+1},document};
    });
  }
  function inventory(filter) {
    const result = deviceIndex(unitOverview(store.all()), filter);
    ensure(result, 422, 'filter', '请选择有效的样机状态。');
    return result;
  }
  function inspect(id) {
    requireUnit(id);
    return unitOverview(store.all()).find(row => row.id === id);
  }
  function withdraw(code,key,input) {
    const evidence=[...new Set(Array.isArray(input.evidence)?input.evidence:[])];
    ensure(evidence.length,422,'evidence','请指明要撤回的试用片段');
    ensure(evidence.every(id=>typeof id==='string'&&/^[a-z0-9-]{1,40}$/i.test(id)),
      422,'evidence','撤回片段编号格式不正确');
    return store.mutateRecord(code,'withdraw',key,{token:input.token??null,evidence},record=>{
      ensure(input.token&&input.token===record.withdrawToken,403,'relation',
        '只有与原试用关系一致的来件才能撤回这份记录');
      const removed=new Set(record.withdrawals.flatMap(entry=>entry.evidence));
      const available=new Set(record.summary.included.map(row=>row.id));
      ensure(evidence.every(id=>available.has(id)),409,'evidence','片段不属于这份记录或已撤回');
      ensure(!evidence.some(id=>removed.has(id)),409,'already_withdrawn','该片段的撤回已办理，不能重复处理');
      const at=clock().toISOString();
      const next={...record,withdrawals:[...record.withdrawals,{at,evidence}]};
      const shown=present(next);
      return {
        next,
        response:{
          code,record:code,withdrawnAt:at,withdrawn:evidence,
          retained:shown.summary.included.length,sufficient:shown.summary.sufficient,reused:false,
        },
      };
    });
  }
  return {
    rooms,work,devices,sample,dispatch,inventory,inspect,withdraw,
    timeline:id=>store.group(id).history,
    signed:code=>present(store.signed(code)),
    records:()=>store.records().map(indexRecord),
    comparison:(first,second)=>compare(store.signed(first),store.signed(second)),
    printable:code=>print(store.signed(code)),
    close:store.close,
  };
}
