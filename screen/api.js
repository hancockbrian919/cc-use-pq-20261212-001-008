export class ServiceError extends Error {
  constructor(response,value) {
    super(value.message);
    this.status=response.status;
    this.code=value.code;
    this.details=value.details;
  }
}

export async function get(path,options={}) {
  const res=await fetch('/api/'+path,options);
  const data=await res.json();
  if(!res.ok) throw new ServiceError(res,data);
  return data;
}
export function operate(room,kind,key,value) {
  return get('room/'+room+'/'+kind,{
    method:'POST',
    headers:{'content-type':'application/json','x-operation':key},
    body:JSON.stringify(value),
  });
}
export function withdraw(code,key,value) {
  return get('record/'+code+'/withdraw',{
    method:'POST',
    headers:{'content-type':'application/json','x-operation':key},
    body:JSON.stringify(value),
  });
}
