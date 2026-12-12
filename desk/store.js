import {DatabaseSync} from 'node:sqlite';
import {desks} from '../devices/catalog.js';
import {ensure} from '../trials/rules.js';

const decode = row => row && JSON.parse(row.value);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
}

export function openStore(path) {
  const db=new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=2500;
    CREATE TABLE IF NOT EXISTS desks (id TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS records (code TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY,signature TEXT NOT NULL,value TEXT NOT NULL);
  `);
  const init=db.prepare('INSERT OR IGNORE INTO desks VALUES (?,?)');
  const selectDesk=db.prepare('SELECT value FROM desks WHERE id=?');
  const selectDesks=db.prepare('SELECT value FROM desks ORDER BY rowid');
  const updateDesk=db.prepare('UPDATE desks SET value=? WHERE id=?');
  const updateRecord=db.prepare('UPDATE records SET value=? WHERE code=?');
  const selectRecord=db.prepare('SELECT value FROM records WHERE code=?');
  const selectRecords=db.prepare('SELECT value FROM records ORDER BY rowid');
  const record=db.prepare('INSERT INTO records VALUES (?,?)');
  const selectOrder=db.prepare('SELECT signature,value FROM orders WHERE id=?');
  const order=db.prepare('INSERT INTO orders VALUES (?,?,?)');

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result=fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  try {
    transaction(()=>{
      for (const desk of desks) init.run(desk.id,JSON.stringify({
        id:desk.id,state:'idle',revision:0,scenario:null,device:null,window:null,lastCode:null,history:[],
      }));
    });
  } catch(error) {
    db.close();
    throw error;
  }

  function group(id) {
    const row=decode(selectDesk.get(id));
    ensure(row,404,'desk','找不到体验位');
    return row;
  }
  function signed(code) {
    const row=decode(selectRecord.get(code));
    ensure(row,404,'record','找不到这份体验记录');
    return row;
  }

  function mutate(id, kind, key, input, transition) {
    ensure(typeof key==='string'&&/^[a-z0-9_-]{8,80}$/i.test(key),400,'key','操作号格式不正确');
    const signature=JSON.stringify(canonical({id,kind,input}));
    return transaction(()=>{
      const old=selectOrder.get(key);
      if (old) {
        ensure(old.signature===signature,409,'different_order','操作号已用于另一项办理');
        return {...decode(old),reused:true};
      }
      const {next,document}=transition(group(id));
      if (document) record.run(document.code,JSON.stringify(document));
      updateDesk.run(JSON.stringify(next),id);
      const response={id,state:next.state,revision:next.revision,record:document?.code??null};
      order.run(key,signature,JSON.stringify(response));
      return {...response,reused:false};
    });
  }

  function mutateRecord(code, kind, key, input, transition) {
    ensure(typeof key==='string'&&/^[a-z0-9_-]{8,80}$/i.test(key),400,'key','操作号格式不正确');
    const signature=JSON.stringify(canonical({code,kind,input}));
    return transaction(()=>{
      const old=selectOrder.get(key);
      if (old) {
        ensure(old.signature===signature,409,'different_order','操作号已用于另一项办理');
        return {...decode(old),reused:true};
      }
      const transitionResult=transition(signed(code));
      updateRecord.run(JSON.stringify(transitionResult.next),code);
      const response=transitionResult.response;
      order.run(key,signature,JSON.stringify(response));
      return {...response,reused:false};
    });
  }
  return {
    all:()=>selectDesks.all().map(decode),
    records:()=>selectRecords.all().map(decode),
    group,signed,mutate,mutateRecord,
    close:()=>db.close(),
  };
}
