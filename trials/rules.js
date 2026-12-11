import {scenarioBy,deviceBy,deskBy,compatibility} from '../devices/catalog.js';
import {observations} from './analysis.js';

export class Problem extends Error {
  constructor(status, code, message, details={}) {
    super(message);
    this.status=status;
    this.code=code;
    this.details=details;
  }
}

export function ensure(ok,status,code,message,details) {
  if (!ok) throw new Problem(status,code,message,details);
}

export function versionIs(group, revision) {
  ensure(Number.isSafeInteger(revision)&&group.revision===revision,409,'stale',
    '体验版次已变更，请重新读取。',{current:group.revision});
}

export function requireDesk(id) {
  const desk=deskBy(id);
  ensure(desk,404,'desk','找不到体验位');
  return desk;
}

export function requireScenario(id) {
  const scenario=scenarioBy(id);
  ensure(scenario,404,'scenario','找不到体验任务');
  return scenario;
}

export function requireUnit(id) {
  const device=deviceBy(id);
  ensure(device,404,'unit','找不到样机');
  return device;
}

export function requireHeld(trial) {
  ensure(trial.state==='held',409,'idle','先选定并领取样机');
  return trial;
}

function position(raw,limit) {
  return Number.isInteger(raw)&&raw>=0&&raw<=limit;
}

export function windowFor(scenario,input) {
  const {from,through}=input;
  ensure(position(from,scenario.range) && position(through,scenario.range)&&through>from,422,
    'window','采样范围须落在任务范围内，且结束晚于开始');
  return {from,through};
}

export function choose(trial, input, occupied) {
  const desk=requireDesk(trial.id);
  const scenario=requireScenario(input.scenario);
  const device=requireUnit(input.device);
  const fit=compatibility(desk,device,scenario,!occupied.has(device.id));
  ensure(fit.ready,409,'compatibility','无法领取这台样机',{reasons:fit.reasons});
  return {...trial,state:'held',scenario:scenario.id,device:device.id,
    window:{from:0,through:scenario.range}};
}

export function attempt(trial,window) {
  requireHeld(trial);
  const scenario=requireScenario(trial.scenario);
  return observations(scenario,requireUnit(trial.device),windowFor(scenario,window));
}

export function adjust(trial,input) {
  requireHeld(trial);
  return {...trial,window:windowFor(requireScenario(trial.scenario),input)};
}
