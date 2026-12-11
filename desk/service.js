import {availableScenarios,suggestions} from '../devices/catalog.js';
import {adjust,attempt,choose,ensure,requireDesk,requireHeld,requireScenario,requireUnit,versionIs} from '../trials/rules.js';
import {compare,indexRecord,print,sign} from '../trials/records.js';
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
  return {
    rooms,work,devices,sample,dispatch,inventory,inspect,
    timeline:id=>store.group(id).history,
    signed:store.signed,
    records:()=>store.records().map(indexRecord),
    comparison:(first,second)=>compare(store.signed(first),store.signed(second)),
    printable:code=>print(store.signed(code)),
    close:store.close,
  };
}
