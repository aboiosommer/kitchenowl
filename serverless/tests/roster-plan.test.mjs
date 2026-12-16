import assert from 'node:assert/strict';
import test from 'node:test';
import { planRosterActivation, planRosterStage } from '../ops/roster-plan.mjs';

const name='projects/demo-manzil/databases/(default)/documents/households/home';
const pair=[{uid:'first',role:'owner',name:'مالك البيت'},{uid:'second',role:'member',name:'فرد من البيت'}];
const root={name,updateTime:'2026-12-16T00:00:00Z',fields:{memberUids:{arrayValue:{values:pair.slice().reverse().map(p=>({stringValue:p.uid}))}}}};

test('operator staging is create-only and activation changes only the authority marker',()=>{
  const [stage]=planRosterStage(root,null,pair);
  assert.deepEqual(stage.currentDocument,{exists:false});
  assert.equal(stage.update.name,name+'/access/roster');
  const roster={...stage.update,updateTime:root.updateTime};
  assert.deepEqual(planRosterStage(root,roster,pair),[]);
  assert.deepEqual(planRosterActivation(root,roster,pair),[{
    update:{name,fields:{accessMode:{stringValue:'roster-required'}}},
    updateMask:{fieldPaths:['accessMode']},
    currentDocument:{updateTime:root.updateTime},
  }]);
  assert.throws(()=>planRosterStage(root,null,pair.map((x,i)=>i===1?{...x,uid:'former'}:x)));
  assert.throws(()=>planRosterActivation(root,null,pair));
  assert.throws(()=>planRosterActivation(root,{...roster,name:name+'/access/wrong'},pair));
  assert.throws(()=>planRosterStage({...root,fields:{...root.fields,accessMode:{stringValue:'roster-required'}}},null,pair));
});
