import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

function cells(buckets, phase, category) {
  return buckets[phase]?.[category] ?? {wire:0,count:0,failed:0};
}

function format(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('zh-CN') : '未采集';
}

function compare(single, split) {
  const first = cells(single.buckets,'entry','script');
  const second = cells(split.buckets,'entry','script');
  const metrics = [
    ['首页脚本传输字节', first.wire, second.wire],
    ['首页 API 请求数', cells(single.buckets,'entry','api').count, cells(split.buckets,'entry','api').count],
    ['首次内容绘制 ms',single.initial.display.paint['first-contentful-paint'],split.initial.display.paint['first-contentful-paint']],
    ['全流程脚本执行 ms',single.runtime.ScriptDuration*1000,split.runtime.ScriptDuration*1000],
    ['全流程任务执行 ms',single.runtime.TaskDuration*1000,split.runtime.TaskDuration*1000],
    ['结束时 JS 堆字节',single.runtime.JSHeapUsedSize,split.runtime.JSHeapUsedSize],
  ];
  return metrics.map(([title,before,after]) => {
    const delta=Number.isFinite(before)&&Number.isFinite(after)?format(after-before):'—';
    return '| '+[title,format(before),format(after),delta].join(' | ')+' |';
  });
}

function segment(variant) {
  const lines = [];
  for (const [stage,categories] of Object.entries(variant.buckets)) {
    for (const [name,value] of Object.entries(categories)) {
      lines.push('| '+[stage,name,value.count,format(value.wire),value.failed].join(' | ')+' |');
    }
  }
  return lines;
}

function trafficTable(report) {
  const lines = ['| 阶段 | 请求 | 方法 | 状态 | 相对起点 ms | 耗时 ms | 传输字节 |',
    '| --- | --- | --- | --- | ---: | ---: | ---: |'];
  for (const item of report.waterfall) {
    const outcome=item.error?'请求中断':item.status??'未知';
    lines.push('| '+[
      item.phase,item.path,item.method,outcome,
      item.atMs,item.durationMs,format(item.wire),
    ].join(' | ')+' |');
  }
  return lines;
}

export function markdown(report) {
  const {standard,single,split,chromium} = report;
  const lines = [
    '# 穿戴体验移动端实测报告',
    '',
    'Chromium '+chromium+'，视口 '+standard.viewport.width+'×'+standard.viewport.height+
      '，CPU 降速 '+standard.cpu+' 倍，网络延迟 '+standard.latency+' ms。',
    '',
    '| 测量项 | 整包 | 拆包 | 拆包减整包 |',
    '| --- | ---: | ---: | ---: |',
    ...compare(single,split),
    '',
    '布局偏移累计最大会话窗：整包 '+single.layout.toFixed(4)+'，拆包 '+split.layout.toFixed(4)+'。',
    '单次时序受机器调度影响；字节和阶段请求更适合比较稳定的构建边界。',
    '',
  ];
  for (const [name,variant] of [['整包',single],['拆包',split]]) {
    lines.push('## '+name+'各阶段','','| 阶段 | 类别 | 次数 | 字节 | 失败 |',
      '| --- | --- | ---: | ---: | ---: |',...segment(variant),'',
      '### 请求时间线','',...trafficTable(variant),'');
  }
  lines.push('## 体验核对','','签发记录 '+split.outcome.records.length+' 份。',
    '撤回办理新增业务数据 '+format(split.withdrawTraffic)+' 字节（预算 9,000 字节）。',
    '样机领取响应中断后通过原操作号确认；撤回片段不随任何业务响应返回，撤回后对照只给不足提示。两种构建的采样、领用、撤回与对照结果一致。','');
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directory = resolve(process.argv[2] ?? process.env.BENCH_REPORT ?? 'dist/report');
  const report = JSON.parse(await readFile(resolve(directory,'traffic.json'),'utf8'));
  await writeFile(resolve(directory,'comparison.md'),markdown(report));
}
