import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join, extname} from 'node:path';
import {ensure,Problem} from '../trials/rules.js';

const media={'.html':'text/html','.css':'text/css','.js':'text/javascript'};

function response(res,status,type,data,options={}) {
  res.writeHead(status,{'content-type':type+'; charset=utf-8','cache-control':'no-store',...options});
  res.end(data);
}

const json=(res,status,data)=>response(res,status,'application/json',JSON.stringify(data));

async function body(req) {
  ensure(req.headers['content-type']?.split(';')[0]==='application/json',
    415,'format','请求须使用 JSON');
  let count=0;
  const buffers=[];
  for await (const chunk of req) {
    count+=chunk.length;
    if (count<=8192) buffers.push(chunk);
  }
  ensure(count<=8192,413,'size','提交超出大小上限');
  let value;
  try {value=JSON.parse(Buffer.concat(buffers));}
  catch {throw new Problem(400,'json','无法读取提交内容');}
  ensure(value&&typeof value==='object'&&!Array.isArray(value),400,'json','需要提交单个对象');
  return value;
}

function reading(model,path,params) {
  if (path==='/api/rooms') return model.rooms();
  if (path==='/api/units') return model.inventory(params.get('filter')??'all');
  const unit=path.match(/^\/api\/unit\/([a-z-]+)$/);
  if (unit) return model.inspect(unit[1]);
  if (path==='/api/records') return model.records();
  if (path==='/api/compare') return model.comparison(params.get('left'),params.get('right'));
  const record=path.match(/^\/api\/record\/([a-z]+-\d+)$/);
  if (record) return model.signed(record[1]);
  const match=path.match(/^\/api\/room\/([a-z]+)(?:\/(devices|sample|timeline))?$/);
  ensure(match,404,'route','没有此查询入口');
  const [,id,feature]=match;
  if (feature==='devices') return model.devices(id,params.get('scenario'));
  if (feature==='sample') return model.sample(id,{
    from:params.has('from')?Number(params.get('from')):NaN,
    through:params.has('through')?Number(params.get('through')):NaN,
  });
  if (feature==='timeline') return model.timeline(id);
  return model.work(id);
}

async function asset(res,path,directory) {
  const file=path==='/'?'index.html':path.slice(1);
  ensure(/^(?:chunks\/)?[\w-]+\.(?:js|css|html)$/.test(file),404,'asset','未找到界面资源');
  let content;
  try {content=await readFile(join(directory,file));}
  catch(error) {
    if (error.code==='ENOENT') throw new Problem(404,'asset','未找到界面资源');
    throw error;
  }
  response(res,200,media[extname(file)],content,{
    'content-length':content.length,
    'cache-control':file.startsWith('chunks/')?'public,max-age=31536000,immutable':'no-cache',
  });
}

export function http(model,directory) {
  return createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    try {
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname;
      if (req.method==='POST') {
        const roomAction=path.match(/^\/api\/room\/([a-z]+)\/(choose|window|cancel|sign)$/);
        if (roomAction) {
          const value=model.dispatch(roomAction[1],roomAction[2],req.headers['x-operation'],await body(req));
          return json(res,value.reused?200:201,value);
        }
        const withdrawal=path.match(/^\/api\/record\/([a-z]+-\d+)\/withdraw$/);
        ensure(withdrawal,404,'route','没有此办理入口');
        ensure(req.headers['x-operation'],400,'key','操作号格式不正确');
        const value=model.withdraw(withdrawal[1],req.headers['x-operation'],await body(req));
        return json(res,value.reused?200:201,value);
      }
      ensure(req.method==='GET',405,'method','此入口只可读取');
      const slip=path.match(/^\/api\/record\/([a-z]+-\d+)\.txt$/);
      if (slip) return response(res,200,'text/plain',model.printable(slip[1]),{
        'content-disposition':'attachment; filename="trial-'+slip[1]+'.txt"',
      });
      if (path.startsWith('/api/')) return json(res,200,reading(model,path,url.searchParams));
      return await asset(res,path,directory);
    } catch(error) {
      if (error instanceof Problem) return json(res,error.status,{
        code:error.code,message:error.message,details:error.details,
      });
      console.error(error);
      return json(res,500,{code:'runtime',message:'体验柜台暂不可用'});
    }
  });
}
