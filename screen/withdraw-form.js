import {withdraw,ServiceError} from './api.js';
import {action,box,button,heading,node,p} from './dom.js';

// 撤回办理表单：只有输入与原试用关系一致的来件口令才能提交；
// 同一份撤回重复送达只处理一次，回执丢失时可凭原操作号重新确认。
export async function withdrawPanel(host,record,signal,refresh) {
  const marks=record.withdrawalMarks??[];
  const status=box();
  host.replaceChildren(heading(4,'撤回办理',{'data-withdraw-form':true}));
  const token=node('input',{name:'token',required:true,autocomplete:'off',value:record.withdrawToken??''});
  const checks=record.summary.included.map(row=>node('label',{},
    node('input',{type:'checkbox',name:'evidence',value:row.id}),
    row.id+' · '+row.second+' 秒'));
  const chosen=()=>[...host.querySelectorAll('input[name="evidence"]:checked')].map(input=>input.value);
  const state={key:null,evidence:null};
  host.dataset.operation='';
  async function send() {
    if(!state.key) {
      const evidence=chosen();
      if(!evidence.length) {status.replaceChildren(p('请勾选要撤回的片段。',{class:'problem'}));return;}
      state.evidence=evidence;
      state.key=crypto.randomUUID();
      host.dataset.operation=state.key;
    }
    status.replaceChildren(p('正在办理撤回…',{class:'hint'}));
    try {
      const result=await withdraw(record.code,state.key,{token:token.value,evidence:state.evidence});
      status.replaceChildren(p((result.reused?'该撤回此前已办理，已取回原回执。':'撤回办理完成。')+
        ' 保留 '+result.retained+' 条片段。',{'data-withdraw-done':String(result.reused)}));
      await refresh();
    } catch(error) {
      if(error instanceof ServiceError&&error.status<500) {
        state.key=null;
        host.dataset.operation='';
        status.replaceChildren(p(error.message,{class:'problem','data-withdraw-error':error.code}));
      } else {
        status.replaceChildren(p('撤回回执暂未收到。',{class:'problem'}),
          action(button('重新确认',send,{'data-withdraw-retry':true})));
      }
    }
  }
  host.append(
    node('fieldset',{},node('legend',{},'撤回范围'),...checks),
    node('label',{},'来件关系口令',token),
    action(button('提交撤回',send,{'data-withdraw':true})),
    status,
  );
}
