export function node(name,attributes,...content) {
  const element=document.createElement(name);
  for (const [key,value] of Object.entries(attributes)) {
    if (value!==false&&value!==undefined) element.setAttribute(key,value===true?'':String(value));
  }
  element.append(...content);
  return element;
}
export const p=(text,attrs={})=>node('p',attrs,text);
export const heading=(n,text,attrs={})=>node('h'+n,attrs,text);
export const action=(...children)=>node('div',{class:'actions'},...children);
export const box=(...children)=>node('section',{class:'panel'},...children);
export const list=(items)=>node('ul',{class:'items'},...items);
export const item=(...children)=>node('li',{},...children);

export function button(label,click,attrs={}) {
  const element=node('button',{type:'button',...attrs},label);
  element.addEventListener('click',click);
  return element;
}
export function select(name,options,change) {
  const element=node('select',{name},...options.map(o=>node('option',{value:o.id,disabled:o.disabled},o.title)));
  element.addEventListener('change',change);
  return element;
}
export function interval(window,maximum,change) {
  const fields=['from','through'].map(key=>node('input',{
    type:'number',min:0,max:maximum,step:1,value:window[key],name:key,required:true,
  }));
  const input=()=>Object.fromEntries(fields.map(field=>[field.name,field.valueAsNumber]));
  const block=node('fieldset',{},node('legend',{},'采样区间（秒）'),
    node('label',{},'开始',fields[0]),node('label',{},'结束',fields[1]));
  block.addEventListener('input',change);
  return {block,input,valid:()=>fields.every(field=>field.reportValidity())};
}
