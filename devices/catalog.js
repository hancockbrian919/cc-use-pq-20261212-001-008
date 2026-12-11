const events = {
  captions:[
    {at:2,lag:440,signal:85,action:true},
    {at:5,lag:610,signal:72,action:true},
    {at:8,lag:520,signal:84,action:true},
    {at:12,lag:720,signal:81,action:true},
    {at:17,lag:810,signal:77,action:false},
    {at:21,lag:540,signal:79,action:true},
  ],
  navigation:[
    {at:1,lag:300,signal:87,action:true},
    {at:4,lag:380,signal:91,action:true},
    {at:7,lag:690,signal:74,action:false},
    {at:10,lag:410,signal:88,action:true},
    {at:12,lag:480,signal:82,action:true},
    {at:17,lag:330,signal:86,action:true},
  ],
  gestures:[
    {at:1,lag:180,signal:92,action:true},
    {at:4,lag:200,signal:86,action:true},
    {at:9,lag:240,signal:84,action:true},
    {at:13,lag:210,signal:85,action:true},
    {at:15,lag:320,signal:78,action:true},
    {at:21,lag:490,signal:68,action:false},
  ],
};

export const scenarios = [
  {id:'captions',title:'在展厅查看双语讲解',mode:'display',skills:['captions','offline'],
    minutes:4,space:'quiet',charge:35,range:24,minSamples:4,minQuality:75,maxLatency:850,
    story:'在模拟展厅听六段说明，检查字幕是否按时显示以及断续片段。'},
  {id:'navigation',title:'沿导览路线查看转向提示',mode:'display',skills:['direction'],
    minutes:3,space:'walking',charge:27,range:19,minSamples:5,minQuality:78,maxLatency:620,
    story:'沿标记的室内路线走动，核对转向提示漏报及重新出现。'},
  {id:'gestures',title:'免触控翻阅展板',mode:'gesture',skills:['tap'],
    minutes:2,space:'table',charge:20,range:22,minSamples:4,minQuality:70,maxLatency:650,
    story:'坐在体验桌边依次前后翻阅，通过合成事件复核响应。'},
];

export const units = [
  {id:'iris-east',title:'虹膜眼镜 · 东侧样机',family:'虹膜',kind:'智能眼镜',serial:'I-201',
    skills:['captions','offline','direction'],charge:68,offset:0,firmware:'2.1',minFit:53,maxFit:67},
  {id:'iris-west',title:'虹膜眼镜 · 西侧样机',family:'虹膜',kind:'智能眼镜',serial:'I-202',
    skills:['captions','offline','direction'],charge:30,offset:55,firmware:'2.0',minFit:53,maxFit:67},
  {id:'sparrow',title:'云雀眼镜 · 体验款',family:'云雀',kind:'智能眼镜',serial:'S-102',
    skills:['captions','offline','direction','tap'],charge:59,offset:128,firmware:'1.7',minFit:50,maxFit:64},
  {id:'loop',title:'环扣指环 · 桌面样机',family:'环扣',kind:'智能指环',serial:'L-011',
    skills:['tap'],charge:52,offset:-45,firmware:'3.0',minFit:47,maxFit:69},
  {id:'cobble',title:'青石眼镜 · 联网款',family:'青石',kind:'智能眼镜',serial:'C-041',
    skills:['captions','direction'],charge:77,offset:19,firmware:'1.6',minFit:51,maxFit:68},
];

export const desks = [
  {id:'north',title:'北窗体验位',spaces:['quiet','walking'],fit:57},
  {id:'south',title:'南桌体验位',spaces:['quiet','table'],fit:61},
  {id:'wide',title:'宽廊体验位',spaces:['walking','table'],fit:66},
];

function get(rows,id) {
  return rows.find(row=>row.id===id);
}
export const scenarioBy = id => get(scenarios,id);
export const deviceBy = id => get(units,id);
export const deskBy = id => get(desks,id);

export function compatibility(desk, device, scenario, available = true) {
  const reasons = [];
  if (!desk.spaces.includes(scenario.space)) reasons.push('场地不支持');
  if (desk.fit < device.minFit || desk.fit > device.maxFit) reasons.push('样机佩戴范围不适配');
  if (scenario.skills.some(skill=>!device.skills.includes(skill))) reasons.push('设备缺少任务能力');
  if (device.charge < scenario.charge) reasons.push('电量不足以完成体验');
  if (!available) reasons.push('样机正在另一体验位使用');
  return {ready:!reasons.length,reasons};
}

export function suggestions(desk, scenario, used) {
  return units.map(unit => {
    const result = compatibility(desk,unit,scenario,!used.has(unit.id));
    return {id:unit.id,title:unit.title,kind:unit.kind,firmware:unit.firmware,charge:unit.charge,...result};
  });
}

export function demoSignals(scenario, device) {
  return events[scenario.id].map((event,index) => ({
    id:'S'+(index+1),
    second:event.at,
    response:Math.max(0,event.lag+device.offset),
    quality:Math.min(100,Math.max(0,event.signal-Math.round(device.offset/27))),
    registered:event.action,
  }));
}

export function availableScenarios(desk) {
  return scenarios.map(scenario => ({
    id:scenario.id,
    title:scenario.title,
    minutes:scenario.minutes,
    mode:scenario.mode,
    supported:desk.spaces.includes(scenario.space),
  }));
}
