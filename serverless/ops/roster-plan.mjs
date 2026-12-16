const uidPattern = /^[A-Za-z0-9_-]{1,128}$/;
const rootPattern = /^projects\/[a-z0-9-]+\/databases\/\(default\)\/documents\/households\/home$/;
const string = stringValue => ({stringValue});
const map = fields => ({mapValue:{fields}});
const key = value => typeof value === 'string' && uidPattern.test(value);

function verifyLegacy(root, verified) {
  const current = root.fields;
  if (!rootPattern.test(root.name) || !root.updateTime ||
      (current?.accessMode?.stringValue ?? 'legacy') !== 'legacy') throw Error('Legacy authority required');
  const approved = verified.map(entry=>entry.uid);
  const allowlist = current.memberUids?.arrayValue?.values?.map(value=>value.stringValue);
  if (verified.length!==2 || verified[0].role!=='owner' || verified[1].role!=='member' ||
      !approved.every(key) || new Set(approved).size!==2 || allowlist?.length!==2 ||
      !approved.every(uid=>allowlist.includes(uid))) throw Error('Verified pair does not match legacy authority');
  return root.name + '/access/roster';
}

function matchesRoster(roster, expectedName, verified) {
  const actual = roster?.fields, members = actual?.members?.mapValue?.fields;
  return roster?.name===expectedName && Boolean(roster.updateTime) &&
    Number(actual?.schema?.integerValue)===1 && actual.ownerUid?.stringValue===verified[0].uid &&
    Object.keys(members??{}).length===2 && verified.every(({uid,role})=>{
      const entry = members?.[uid]?.mapValue?.fields;
      const name = entry?.name?.stringValue;
      return entry?.role?.stringValue===role && entry.invitationId?.nullValue===null &&
        typeof name==='string' && name.trim().length>0 && name.length<=60;
    });
}

export function planRosterStage(root, roster, verified) {
  const name = verifyLegacy(root,verified);
  if (roster) {
    if (!matchesRoster(roster,name,verified)) throw Error('Existing roster differs from the approved pair');
    return [];
  }
  const members = Object.fromEntries(verified.map(({uid,role,name})=>{
    if (typeof name!=='string' || !name.trim() || name.length>60) throw Error('Invalid roster display label');
    return [uid,map({name:string(name),role:string(role),invitationId:{nullValue:null}})];
  }));
  return [{
    update:{name,fields:{
      schema:{integerValue:'1'},ownerUid:string(verified[0].uid),members:map(members),
      lastChangedUid:string(verified[0].uid),
    }},
    updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}],
    currentDocument:{exists:false},
  }];
}

export function planRosterActivation(root, roster, verified) {
  const name = verifyLegacy(root,verified);
  if (!matchesRoster(roster,name,verified)) throw Error('Verified staged roster required');
  // Submit inside a transaction that read both the staged roster and the root.
  return [{
    update:{name:root.name,fields:{accessMode:string('roster-required')}},
    updateMask:{fieldPaths:['accessMode']},
    currentDocument:{updateTime:root.updateTime},
  }];
}
