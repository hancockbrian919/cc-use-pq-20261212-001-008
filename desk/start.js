import {resolve} from 'node:path';
import {experience} from './service.js';
import {http} from './http.js';

const build=process.env.DEMO_BUILD||'split';
if (!['single','split'].includes(build)) throw new Error('请选择 single 或 split 构建');
const model=experience(process.env.DEMO_DB||'experience.sqlite');
const server=http(model,resolve('dist',build));
server.listen(Number(process.env.PORT||8080),'127.0.0.1',()=>{
  console.log('穿戴体验对照台 http://127.0.0.1:'+server.address().port);
});
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>server.close(()=>model.close()));
