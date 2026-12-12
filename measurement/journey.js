import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function walk(page, model, lab, origin) {
  const find=selector=>page.locator(selector);
  const wait=selector=>find(selector).waitFor({state:'visible'});
  const click=selector=>find(selector).click();
  const phase=(name)=>lab.boundary(name);
  const desk=id=>click('[data-open="'+id+'"]');
  async function revision(id,current) {
    await wait('[data-room="'+id+'"][data-revision="'+current+'"]');
    assert.equal(model.work(id).revision,current);
  }
  async function preview(ok) {
    await click('[data-sample]');
    await wait('[data-evidence="'+ok+'"]');
  }

  await page.goto(origin);
  await wait('[data-open="north"]');
  await page.waitForLoadState('networkidle');
  const initial=await lab.metrics();
  phase('open');
  await desk('north');
  await wait('[data-fit="iris-east"]');
  assert.equal(await find('[data-device="iris-west"]').isDisabled(),true);
  assert.equal(await find('[data-device="cobble"]').isDisabled(),true);

  phase('claim');
  const endpoint=origin+'/api/room/north/choose';
  let calls=0;
  await page.route(endpoint,async route=>{
    if(calls++) return route.continue();
    const original=await route.fetch();
    assert.equal(original.status(),201);
    await route.abort('failed');
  });
  await click('[data-device="iris-east"]');
  await page.getByText('办理回执暂未收到。').waitFor();
  assert.equal(model.work('north').revision,1);
  await page.getByRole('button',{name:'重新确认'}).click();
  await wait('[data-trial]');
  await page.getByText('已取回原回执。').waitFor();
  await page.unroute(endpoint);
  assert.equal(model.timeline('north').length,1);

  phase('contention');
  await desk('south');
  await wait('[data-fit="iris-east"]');
  assert.ok((await find('[data-fit="iris-east"]').textContent()).includes('另一体验位'));
  assert.equal(await find('[data-device="iris-east"]').isDisabled(),true);
  await desk('north');
  await wait('[data-trial]');

  phase('sample');
  await find('[name="through"]').fill('5');
  await preview(false);
  assert.equal(await find('[data-sign]').isDisabled(),true);
  assert.equal(model.work('north').revision,1);
  await click('[data-window]');
  await revision('north',2);
  await preview(false);
  await find('[name="through"]').fill('24');
  await click('[data-window]');
  await revision('north',3);
  await preview(true);
  assert.equal(await find('[data-sign]').isEnabled(),true);
  phase('signature');
  await click('[data-sign]');
  await wait('[data-record="north-4"]');
  assert.equal(model.work('north').state,'idle');
  assert.equal(model.signed('north-4').summary.counts.valid,4);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByText('下载体验记录').click()]);
  const slip=await readFile(await download.path(),'utf8');
  assert.ok(slip.includes('序列号 I-201'));

  phase('repeat');
  await desk('south');
  await wait('[data-fit="iris-east"]');
  assert.equal(await find('[data-device="iris-east"]').isEnabled(),true);
  await click('[data-device="sparrow"]');
  await revision('south',1);
  await preview(true);
  await click('[data-sign]');
  await wait('[data-record="south-2"]');
  phase('comparison');
  await click('[data-compare]');
  await wait('[data-outcome="left"]');
  const comparison=model.comparison('north-4','south-2');
  assert.equal(comparison.common,6);
  assert.equal(comparison.numberOfSharedSuccesses,3);
  assert.deepEqual(comparison.rates,{left:66.7,right:50});

  phase('withdraw');
  assert.ok(model.comparison('north-4','south-2').rows.some(row=>row.id==='S1'));
  // 重新打开档案：撤回入口先只显示进度，点击办理才加载撤回表单与口令输入
  await click('#archive');
  await click('[data-detail="north-4"]');
  await wait('[data-withdraw-progress="false"]');
  await click('[data-withdraw-open]');
  await wait('[data-withdraw-form]');
  const detail=model.signed('north-4');
  assert.equal(detail.withdrawn,undefined);
  const token=detail.withdrawToken;
  assert.ok(token&&token.length>=16);
  // 监听器只在撤回办理后挂载：此后任何业务响应（含重新取回的旧明细）都不得含撤回片段
  const bodies=[];
  page.on('response',async response=>{
    const url=new URL(response.url());
    if(url.origin!==origin||!url.pathname.startsWith('/api/')) return;
    try {bodies.push({path:url.pathname,text:await response.text()});}
    catch { /* 响应体已被释放时跳过，下载内容已单独核对 */ }
  });
  const withdrawKey='withdraw-order-0001';
  const receipt=await page.evaluate(async({origin,token,key})=>{
    const res=await fetch(origin+'/api/record/north-4/withdraw',{
      method:'POST',headers:{'content-type':'application/json','x-operation':key},
      body:JSON.stringify({token,evidence:['S1','S2','S3']}),
    });
    return {status:res.status,body:await res.json()};
  },{origin,token,key:withdrawKey});
  assert.equal(receipt.status,201);
  assert.deepEqual(receipt.body.withdrawn,['S1','S2','S3']);
  assert.equal(receipt.body.sufficient,false);
  // 同一来件重复送达只能处理一次：原操作号重放返回同一回执，撤回台账不增加
  const replay=await page.evaluate(async({origin,token,key})=>{
    const res=await fetch(origin+'/api/record/north-4/withdraw',{
      method:'POST',headers:{'content-type':'application/json','x-operation':key},
      body:JSON.stringify({token,evidence:['S1','S2','S3']}),
    });
    return {status:res.status,body:await res.json()};
  },{origin,token,key:withdrawKey});
  assert.equal(replay.status,200);
  assert.equal(replay.body.reused,true);
  assert.equal(replay.body.withdrawnAt,receipt.body.withdrawnAt);
  assert.equal(model.signed('north-4').withdrawalMarks.length,1);
  // 撤回前已经打开的旧对照，重新比较时不再给领先结论，且不含撤回片段
  await click('[data-compare]');
  await wait('[data-outcome="insufficient"]');
  const afterCompare=model.comparison('north-4','south-2');
  assert.equal(afterCompare.outcome,'insufficient');
  assert.deepEqual(afterCompare.rows.map(row=>row.id),['S4','S5','S6']);
  assert.ok(afterCompare.left.withdrawnAt);
  assert.equal(afterCompare.right.withdrawnCount,0);
  // 浏览器重新访问已撤回记录仍遵从撤回效果：新会话按旧编号取回，数据与下载都不含撤回片段
  await page.goto(origin);
  await wait('[data-open="north"]');
  const revisit=await page.evaluate(async origin=>{
    const res=await fetch(origin+'/api/record/north-4');
    return res.json();
  },origin);
  assert.equal(revisit.withdrawn,true);
  assert.equal(Object.hasOwn(revisit,'withdrawToken'),false);
  assert.deepEqual(revisit.summary.included.map(row=>row.id),['S4','S5','S6']);
  const redactedSlip=await page.evaluate(async origin=>{
    const res=await fetch(origin+'/api/record/north-4.txt');
    return res.text();
  },origin);
  for(const id of ['S1','S2','S3']) assert.ok(!redactedSlip.includes(id+'\t'));
  assert.ok(redactedSlip.includes('撤回办理'));
  // 另一份未受影响的档案仍可独立下载，内容保持完整
  const intactSlip=await page.evaluate(async origin=>{
    const res=await fetch(origin+'/api/record/south-2.txt');
    return res.text();
  },origin);
  assert.ok(intactSlip.includes('S1\t')&&intactSlip.includes('序列号 S-102'));
  assert.equal(model.signed('south-2').withdrawn,undefined);
  // 撤回办理之后，任何业务响应（含重新取回的旧明细）都不得含撤回片段的编号或采样字段
  const withdrawnRows=['S1','S2','S3'];
  const leaked=bodies.filter(item=>withdrawnRows.some(id=>item.text.includes('"id":"'+id+'"')
    || item.text.includes(id+'\t')));
  assert.deepEqual(leaked.map(item=>item.path),[]);
  phase('timeline');
  await desk('north');
  await page.getByRole('button',{name:'办理流水'}).click();
  await wait('[data-timeline="north"]');
  assert.deepEqual(model.timeline('north').map(row=>row.kind),['choose','window','window','sign']);

  phase('inventory');
  await click('#inventory');
  await wait('[data-unit-detail="iris-east"]');
  await click('[data-filter="held"]');
  await page.getByText('这个状态没有样机。').waitFor();
  await click('[data-filter="ready"]');
  await wait('[data-unit-detail="iris-east"]');
  phase('inspection');
  await click('[data-unit-detail="iris-east"]');
  await wait('[data-unit="iris-east"]');
  assert.deepEqual(model.inspect('iris-east').counters,{supported:4,total:6,available:4});
  await page.waitForLoadState('networkidle');
  const end=await lab.metrics();
  const withdrawTraffic=lab.rows().filter(row=>row.phase==='withdraw'&&row.path.startsWith('/api/'))
    .reduce((sum,row)=>sum+(row.wire||0),0);
  return {
    initial,end,requests:lab.rows(),withdrawTraffic,result:{
      records:model.records().map(row=>model.signed(row.code)),
      timeline:model.timeline('north'),rooms:model.rooms(),comparison,slip,
      withdrawal:receipt.body,
    },
  };
}
