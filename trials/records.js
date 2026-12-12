import {randomBytes} from 'node:crypto';
import {attempt,ensure,requireScenario,requireUnit} from './rules.js';
import {bands,buildSummary,compareRuns} from './analysis.js';

export function sign(trial, code, at) {
  const summary=attempt(trial,trial.window);
  ensure(summary.sufficient,409,'insufficient','采样不足，请扩大体验区间',{
    considered:summary.considered,counts:summary.counts,
  });
  const device=requireUnit(trial.device);
  const scenario=requireScenario(trial.scenario);
  return {
    code,desk:trial.id,at,scenario:scenario.id,scenarioTitle:scenario.title,
    device:device.id,deviceName:device.title,serial:device.serial,firmware:device.firmware,
    window:summary.window,summary:{...summary,bands:bands(scenario,summary)},
    withdrawToken:randomBytes(12).toString('hex'),withdrawals:[],
  };
}

export function indexRecord(record) {
  const {code,desk,at,scenario,scenarioTitle,deviceName,firmware,window}=record;
  const marks=record.withdrawalMarks??record.withdrawals??[];
  const latest=marks.at(-1);
  return {
    code,desk,at,scenario,scenarioTitle,deviceName,firmware,window,
    withdrawnAt:latest?.at??null,withdrawnCount:marks.reduce(
      (total,entry)=>total+entry.evidence.length,0),
  };
}

// 撤回后对外可见的只读视图：原始记录保留在库中，撤回片段绝不随接口离开服务端，
// 所有统计、分段与对照只依据保留部分重新计算。
export function present(record) {
  if(!record.withdrawals?.length) return record;
  const removed=new Set(record.withdrawals.flatMap(entry=>entry.evidence));
  const scenario=requireScenario(record.scenario);
  const originalCount=record.summary.included.length;
  const kept=record.summary.included.filter(row=>!removed.has(row.id));
  const summary=buildSummary(scenario,record.window,kept,originalCount);
  const {withdrawToken,withdrawals,...head}=record;
  return {
    ...head,
    summary:{...summary,bands:bands(scenario,summary).filter(band=>band.considered>0)},
    withdrawn:true,
    withdrawalMarks:withdrawals.map(entry=>({at:entry.at,evidence:[...entry.evidence]})),
  };
}

export function compare(left,right) {
  ensure(left.code!==right.code,422,'same_record','请选择不同的试用记录');
  const shownLeft=present(left);
  const shownRight=present(right);
  return {
    left:indexRecord(shownLeft),right:indexRecord(shownRight),
    ...compareRuns(shownLeft,shownRight),
  };
}

export function print(record) {
  const shown=present(record);
  const format=value=>value===null?'无':String(value);
  return [
    '穿戴体验记录',shown.code,shown.scenarioTitle,shown.deviceName,
    '固件 '+shown.firmware,'序列号 '+shown.serial,'签发 '+shown.at,
    ...(shown.withdrawalMarks??[]).flatMap(mark=>[
      '撤回办理 '+mark.at+' · 撤回片段 '+mark.evidence.join('、'),
    ]),
    '采样范围 '+shown.window.from+' 至 '+shown.window.through+' 秒',
    '总样本 '+shown.summary.considered,
    '有效比例 '+format(shown.summary.successRate)+'%',
    '中位响应 '+format(shown.summary.medianLatency)+' ms',
    '',
    ...shown.summary.included.map(row=>[row.id,row.second,row.response,row.quality,row.result].join('\t')),
    '',
  ].join('\n');
}
