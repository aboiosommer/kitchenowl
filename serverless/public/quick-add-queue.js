const waitingAfterMs=2200;
const uncertainAfterMs=10000;
const cleanFailure=new Set(['permission-denied','unauthenticated','invalid-argument','failed-precondition']);
const outcomes={
  added:'synced',repeated:'synced','already-applied':'synced',
  'already-pending':'present',conflict:'conflict','restore-required':'restore',
};
const exportable=new Set(['saving','waiting','failed','synced','present','conflict','restore']);

export function createQuickAddQueue({submit,identifier,online,active,changed,measure=()=>{}}) {
  const entries=new Map();

  function signal(entry,state) {
    entry.state=state;
    changed(entry);
  }
  function clearTimers(entry) {
    clearTimeout(entry.waitTimer);
    clearTimeout(entry.recheckTimer);
    clearTimeout(entry.removeTimer);
  }
  function finish(entry,state) {
    clearTimers(entry);
    entry.running=false;
    signal(entry,state);
    if (state==='synced'||state==='present') {
      entry.removeTimer=setTimeout(()=>{
        if(entries.get(entry.id)===entry){entries.delete(entry.id);changed(entry);}
      },4200);
    }
  }
  function valid(entry) {
    return entries.get(entry.id)===entry && active(entry.session);
  }
  async function run(entry,replay) {
    if(!valid(entry)||!online())return;
    clearTimers(entry);
    const attempt=++entry.attempt;
    entry.running=true;
    entry.recheck=false;
    signal(entry,'saving');
    entry.waitTimer=setTimeout(()=>{
      if(valid(entry)&&entry.running&&entry.attempt===attempt)signal(entry,'waiting');
    },waitingAfterMs);
    entry.recheckTimer=setTimeout(()=>{
      if(valid(entry)&&entry.running&&entry.attempt===attempt){entry.recheck=true;signal(entry,'waiting');}
    },uncertainAfterMs);
    const started=performance.now();
    try {
      const result=await submit(entry,replay);
      if(!valid(entry)||entry.attempt!==attempt)return;
      measure('server',started);
      finish(entry,outcomes[result]??'failed');
    } catch(error) {
      if(!valid(entry)||entry.attempt!==attempt)return;
      measure('server-error',started);
      if(cleanFailure.has(error?.code) && !replay) finish(entry,'failed');
      else {
        clearTimers(entry);
        entry.running=false;
        entry.recheck=true;
        signal(entry,online()?'failed':'waiting');
      }
    }
  }
  return {
    add(command) {
      const prior=entries.get(command.id);
      if(prior && !['restore','conflict'].includes(prior.state))return;
      if(prior)clearTimers(prior);
      const entry={...command,operationId:identifier(),attempt:0,running:false,state:'saving'};
      entries.set(entry.id,entry);
      run(entry,false);
      return entry.operationId;
    },
    confirm(rows) {
      if(!entries.size)return;
      for(const item of rows){
        const entry=entries.get(item.id);
        if(valid(entry??{})&&entry.operationId===item.eventId&&entry.state!=='synced'){
          entry.attempt++;
          finish(entry,'synced');
        }
      }
    },
    retry(id) {
      const entry=entries.get(id);
      if(!entry||!online()||!['failed','waiting'].includes(entry.state)||((entry.running||entry.state==='waiting')&&!entry.recheck))return;
      run(entry,true);
    },
    dismiss(id) {
      const entry=entries.get(id);
      if(!entry || entry.running)return;
      entries.delete(id);
      clearTimers(entry);
      changed(entry);
    },
    blocks(id) {
      const entry=entries.get(id);
      return Boolean(entry && ['saving','waiting','failed','synced','present'].includes(entry.state));
    },
    connectionChanged() {
      if(!online()){
        for(const entry of entries.values())if(entry.state==='saving')signal(entry,'waiting');
      }else{
        for(const entry of entries.values())if(entry.state==='waiting')changed(entry);
      }
    },
    values() { return [...entries.values()].filter(entry=>exportable.has(entry.state)); },
    reset() {
      for(const entry of entries.values())clearTimers(entry);
      entries.clear();
    },
  };
}
