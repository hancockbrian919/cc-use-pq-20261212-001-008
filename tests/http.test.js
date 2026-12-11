import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {experience} from '../desk/service.js';
import {http} from '../desk/http.js';
import {bundle} from '../measurement/build.js';
import {budget} from '../measurement/budget.js';
import {kind,phases,stability,waterfall} from '../measurement/trace.js';

async function application(t,assets='dist/split') {
  const model=experience(':memory:');
  const server=http(model,assets);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    model.close();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  async function send(path,options) {
    const response=await fetch(origin+path,options);
    return {status:response.status,body:await response.json(),headers:response.headers};
  }
  const post=(room,kind,id,input)=>send('/api/room/'+room+'/'+kind,{
    method:'POST',headers:{'content-type':'application/json','x-operation':id},
    body:JSON.stringify(input),
  });
  return {model,origin,send,post};
}

test('HTTP concurrency grants exactly one exclusive lease for an available unit',async t=>{
  const {model,post,send}=await application(t);
  const input={device:'iris-east',scenario:'captions',revision:0};
  const responses=await Promise.all([
    post('north','choose','parallel-north',input),
    post('south','choose','parallel-south',input),
  ]);
  assert.deepEqual(responses.map(row=>row.status).sort(),[201,409]);
  const winner=responses.find(row=>row.status===201).body.id;
  const loser=winner==='north'?'south':'north';
  assert.equal(model.work(winner).revision,1);
  assert.equal(model.work(loser).revision,0);
  const failure=responses.find(row=>row.status===409).body;
  assert.equal(failure.code,'compatibility');
  assert.deepEqual(failure.details.reasons,['样机正在另一体验位使用']);
  const list=await send('/api/units?filter=held');
  assert.deepEqual(list.body.map(row=>row.holder.id),[winner]);
  assert.equal((await post(winner,'cancel','release-unit',{revision:1})).status,201);
  assert.equal((await post(loser,'choose','new-owner',input)).status,201);
  assert.equal(model.inspect('iris-east').holder.id,loser);
});

test('browser API handles short sampling, stale writes, downloads and absence of prior receipts',async t=>{
  const {model,origin,post,send}=await application(t);
  const choose=await post('north','choose','choose-live',{device:'iris-east',scenario:'captions',revision:0});
  assert.equal(choose.status,201);
  const short=await post('north','window','small-window',{from:0,through:5,revision:1});
  assert.equal(short.status,201);
  const sample=await send('/api/room/north/sample?from=0&through=5');
  assert.equal(sample.status,200);
  assert.equal(sample.body.sufficient,false);
  assert.equal(sample.body.revision,2);
  assert.equal(sample.body.bands[0].considered,1);
  const reject=await post('north','sign','sign-live',{revision:2});
  assert.equal(reject.status,409);
  assert.equal(reject.body.code,'insufficient');
  const restore=await post('north','window','full-window',{from:0,through:24,revision:2});
  assert.equal(restore.status,201);
  const stale=await post('north','sign','sign-live',{revision:2});
  assert.equal(stale.status,409);
  assert.equal(stale.body.details.current,3);
  const committed=await post('north','sign','sign-live',{revision:3});
  assert.equal(committed.status,201);
  const retry=await post('north','sign','sign-live',{revision:3});
  assert.equal(retry.status,200);
  assert.deepEqual(retry.body,{...committed.body,reused:true});
  assert.equal(model.records().length,1);
  const response=await fetch(origin+'/api/record/north-4.txt');
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-disposition'),/trial-north-4\.txt/);
  assert.equal(await response.text(),model.printable('north-4'));
});

test('public API reports user-facing status without writing an unrecognized operation',async t=>{
  const {model,send,post}=await application(t);
  for(const [path,status,code] of [
    ['/api/room/absent',404,'desk'],
    ['/api/record/north-1',404,'record'],
    ['/api/room/north/devices?scenario=absent',404,'scenario'],
    ['/api/unit/unknown',404,'unit'],
    ['/api/units?filter=unknown',422,'filter'],
    ['/api/unknown',404,'route'],
  ]) {
    const result=await send(path);
    assert.equal(result.status,status,path);
    assert.equal(result.body.code,code,path);
    assert.equal(result.headers.get('cache-control'),'no-store');
  }
  const wrong=await post('north','bad','long-order',{revision:0});
  assert.equal(wrong.status,404);
  const noKey=await post('north','choose','?',{revision:0,device:'iris-east',scenario:'captions'});
  assert.equal(noKey.status,400);
  assert.equal(noKey.body.code,'key');
  const payload=await send('/api/room/north/choose',{
    method:'POST',headers:{'content-type':'application/json','x-operation':'content-invalid'},body:'[1,2]',
  });
  assert.equal(payload.status,400);
  assert.equal(payload.body.code,'json');
  assert.equal(model.work('north').revision,0);
  assert.equal(model.timeline('north').length,0);
});

test('both builds lock manifest bytes and serve entry and deferred resources with distinct policies',async t=>{
  const output=await mkdtemp(join(tmpdir(),'bench-assets-'));
  t.after(()=>rm(output,{recursive:true,force:true}));
  const builds=await bundle(output);
  assert.equal(builds.single.length,1);
  assert.ok(builds.split.length>=8);
  const short=budget(builds);
  assert.ok(short.split.bytes<short.single.bytes*.7);
  for(const [variant,files] of Object.entries(builds)) {
    for (const file of files) {
      const contents=await readFile(join(output,variant,file.url));
      assert.equal(contents.length,file.bytes);
      assert.equal(createHash('sha256').update(contents).digest('hex'),file.sha256);
      for(const linked of [...file.staticImports,...file.dynamicImports]) {
        assert.ok(files.some(candidate=>candidate.url===linked));
      }
    }
  }
  const {origin}=await application(t,join(output,'split'));
  const landing=await fetch(origin);
  const html=await landing.text();
  assert.equal(landing.status,200);
  assert.match(html,/穿戴体验对照台/);
  assert.equal(landing.headers.get('cache-control'),'no-cache');
  const chunk=builds.split.find(row=>row.sources.includes('screen/comparison.js'));
  assert.ok(chunk.url.startsWith('chunks/'));
  const fetched=await fetch(origin+'/'+chunk.url);
  assert.equal(fetched.status,200);
  assert.match(fetched.headers.get('cache-control'),/immutable/);
  assert.equal(Number(fetched.headers.get('content-length')),chunk.bytes);
  assert.equal((await (await fetch(origin+'/missing.js')).json()).code,'asset');
});

test('browser measurement retains failures, phase offsets and layout windows',()=>{
  const rows=[
    {path:'/main.js',category:'script',phase:'entry',started:1,durationMs:26,wire:260,status:200},
    {path:'/api/room/north/choose',category:'api',phase:'claim',started:1.1,durationMs:10,wire:0,error:'failed'},
    {path:'/api/room/north/choose',category:'api',phase:'claim',started:1.5,durationMs:15,wire:110,status:200},
    {path:'/api/compare',category:'comparison',phase:'comparison',started:2,durationMs:50,wire:120,status:422},
  ];
  const counts=phases(rows);
  assert.deepEqual(counts.claim.api,{wire:110,count:2,failed:1});
  assert.deepEqual(counts.comparison.comparison,{wire:120,count:1,failed:1});
  assert.deepEqual(counts.entry.script,{wire:260,count:1,failed:0});
  const ordered=waterfall(rows.slice().reverse());
  assert.deepEqual(ordered.map(row=>row.atMs),[0,100,500,1000]);
  assert.equal(ordered[1].error,'failed');
  assert.equal(ordered[3].status,422);
  assert.equal(ordered[0].started,undefined);
  assert.equal(kind('/api/room/north/sample'),'sample');
  assert.equal(kind('/api/room/north/timeline'),'timeline');
  assert.equal(kind('/chunks/samples.js'),'script');
  assert.ok(Math.abs(stability([{at:0,value:.03},{at:600,value:.04},{at:2000,value:.06}])-.07)<1e-9);
});
