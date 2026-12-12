import {action,box,button,heading,item,list,p} from './dom.js';

// 撤回入口：进入档案先只展示撤回进度，办理界面按需加载，避免预取旧明细或撤回模块。
export async function withdrawEntry(host,record,signal,refresh) {
  const marks=record.withdrawalMarks??[];
  const progress=()=>marks.length
    ? list(marks.map(mark=>item(
      p('撤回于 '+mark.at,{'data-withdrawn-at':mark.at}),
      p('撤回片段 '+mark.evidence.join('、'),{class:'hint'}),
    )))
    : p('暂无撤回办理。',{class:'hint','data-withdraw-empty':true});
  host.replaceChildren(
    heading(4,marks.length?'撤回办理进度':'撤回试用片段',
      {'data-withdraw-progress':String(marks.length>0)}),
    box(progress()),
  );
  if(marks.length) {
    host.append(p('保留片段 '+record.summary.included.length+' 条'+
      (record.summary.sufficient?'':'，已不足以继续比较'),
      {'data-retained':String(record.summary.sufficient)}));
  }
  if(!record.summary.included.length) return;
  const open=button(marks.length?'再次办理撤回':'办理撤回',async()=>{
    open.disabled=true;
    const {withdrawPanel}=await import('./withdraw-form.js');
    if(signal.aborted) return;
    await withdrawPanel(host,record,signal,refresh);
  },{'data-withdraw-open':true});
  host.append(action(open));
}
