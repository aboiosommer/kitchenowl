import { tr } from './localization.js';
import { sendEmailVerification } from 'firebase/auth';
import { collection, deleteField, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

const roleLabels = {owner:'مالك العائلة',admin:'مسؤول العائلة',member:'فرد من العائلة'};
const stateLabels = {pending:'بانتظار قبول الدعوة',requested:'بانتظار موافقة المسؤول',approved:'معتمدة',revoked:'أُلغيت'};
const el = id => document.getElementById(id);
const validCode = code => /^[A-Za-z0-9]{20}$/.test(code);
const clean = value => value.trim().normalize('NFKC');
async function invitationEmailHash(email) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('').toUpperCase();
}
const node = (tag,text,style) => {
  const instance=document.createElement(tag);
  instance.textContent=text;
  if (style) instance.className=style;
  return instance;
};
function action(label, fn) {
  const control=node('button',label,'secondary');
  control.type='button';
  control.onclick=fn;
  return control;
}

export async function createHousehold(db, auth, householdName, ownerName) {
  const user = auth.currentUser;
  if (!user) throw new Error('unauthenticated');
  await user.reload();
  if (!user.emailVerified) throw new Error('unverified-email');
  await user.getIdToken(true);
  const permit = await getDocFromServer(doc(db, 'householdCreationPermits', user.uid));
  const newId = permit.data()?.householdId;
  if (!validCode(newId ?? '')) throw new Error('creation-not-approved');
  const dirRef = doc(db, 'householdDirectories', user.uid);
  await runTransaction(db, async tx => {
    const snap = await tx.get(dirRef);
    if (auth.currentUser !== user) throw new Error('session-changed');
    tx.set(doc(db, 'households', newId, 'access', 'roster'), {
      schema: 1,
      ownerUid: user.uid,
      lastChangedUid: user.uid,
      updatedAt: serverTimestamp(),
      members: { [user.uid]: { name: clean(ownerName), role: 'owner', invitationId: null } },
    });
    tx.set(doc(db, 'households', newId, 'settings', 'profile'), {
      name: clean(householdName),
      updatedAt: serverTimestamp(),
    });
    const existing = Array.isArray(snap.data()?.householdIds) ? snap.data().householdIds : [];
    const next = [...new Set([newId, ...existing])].slice(0, 10);
    tx.set(dirRef, { householdIds: next, updatedAt: serverTimestamp() });
  });
  return newId;
}

export function initializeFamily({db,auth, household,open,allowed,onNameChange}) {
  const settings = doc(db,household,'settings','profile');
  const rename = el('householdRename');
  const roster = doc(db,household+'/access/roster');
  const invites = collection(db,household+'/invitations');
  const panel=el('familyDialog');
  let view=0, activeInviteEmails=new Set(), memberCount=0;
  const status=(message='')=>{el('familyStatus').textContent=message;};
  function reset() {
    ++view;
    el('familyList').replaceChildren();
    el('familyInvitations').replaceChildren();
    rename.reset();
    rename.hidden = true;
    el('familyCreateInvite').reset();
    el('familyCreateInvite').hidden=true;
    el('familyInviteCode').value='';
    el('familyInviteOutput').hidden=true;
    el('familyRedeemCode').value='';
    status();
  }
  panel.addEventListener('close',reset);
  async function act(operation) {
    const person=auth.currentUser?.uid, generation=view;
    try {
      await operation();
      if (generation===view && person===auth.currentUser?.uid && panel.open) await refresh();
    } catch {
      if (generation===view && panel.open) status(tr('تعذّر حفظ التغيير. تحقّق من الاتصال وصلاحية الدعوة وحاول مجدداً.'));
    }
  }
  async function refresh() {
    const user=auth.currentUser, generation=++view;
    status(tr('جارٍ تحميل أفراد العائلة…'));
    const valid=()=>generation===view && panel.open && user?.uid===auth.currentUser?.uid;
    try {
      const snapshot=await getDocFromServer(roster);
      if (!valid()) return;
      const data=snapshot.data();
      if (!data) { status(tr('إدارة العائلة قيد التفعيل.')); return; }
      const mine=data.members[user.uid]?.role;
      const manager=mine==='owner'||mine==='admin';
      memberCount=Object.keys(data.members).length;
      activeInviteEmails=new Set();
      el('familyList').replaceChildren();
      for (const [uid, person] of Object.entries(data.members)) {
        const row=node('article','','item-row family-row');
        const summary=node('div','','item-details');
        summary.append(node('strong',person.name),node('small',tr(roleLabels[person.role])));
        row.append(summary);
        if (uid===user.uid && mine!=='owner') {
          row.append(action(tr('مغادرة البيت'),()=>{
            if (window.confirm(tr('مغادرة هذا البيت؟ تبقى مشترياتك السابقة في السجل.'))) {
              act(async()=>{ await changeMember(uid,null); location.assign(location.pathname); });
            }
          }));
        }
        if (uid!==user.uid && person.role!=='owner' && (mine==='owner' || (mine==='admin' && person.role==='member'))) {
          if (mine==='owner') {
            row.append(action(person.role==='admin'?tr('إزالة صلاحية الإدارة'):tr('تعيين مسؤول'),()=>
              act(()=>changeMember(uid,{...person,role:person.role==='admin'?'member':'admin'}))));
            row.append(action(tr('نقل الملكية'),()=>{
              if (window.confirm(tr('نقل ملكية البيت إلى هذا الفرد؟ ستتحول صلاحيتك إلى مسؤول.'))) {
                act(()=>transferOwnership(uid,person,data));
              }
            }));
          }
          row.append(action(tr('إزالة من العائلة'),()=>{
            if (window.confirm(tr('إزالة هذا الفرد من العائلة؟ تبقى مشترياته السابقة في السجل.'))) act(()=>changeMember(uid,null));
          }));
        }
        el('familyList').append(row);
      }
      el('familyCreateInvite').hidden=!manager;
      rename.hidden = !manager;
      if (manager) {
        const settingsSnapshot = await getDocFromServer(settings);
        if (!valid()) return;
        el('householdNewName').value = settingsSnapshot.data()?.name ?? '';
      }
      status();
      if (!manager) return;
      const invitations=await getDocsFromServer(query(invites,orderBy('createdAt','desc'),limit(25)));
      if (!valid()) return;
      el('familyInvitations').replaceChildren();
      for (const snapshot of invitations.docs) {
        const invite=snapshot.data();
        if (!['pending','requested'].includes(invite.state)) continue;
        const expired=invite.expiresAt.toMillis()<=Date.now();
        if (!expired && typeof invite.email==='string') activeInviteEmails.add(invite.email.toLowerCase());
        const row=node('article','','item-row family-row');
        const summary=node('div','','item-details');
        summary.append(node('strong',invite.displayName),node('small',expired?tr('انتهت مدة الدعوة'):tr(stateLabels[invite.state])));
        row.append(summary);
        if (invite.state==='pending' && !expired) row.append(action(tr('عرض رمز الدعوة'),()=>{
          el('familyInviteCode').value=snapshot.id;
          el('familyInviteOutput').hidden=false;
          el('familyInviteCode').select();
        }));
        if (invite.state==='requested' && !expired) row.append(action(tr('اعتماد العضوية'),()=>act(()=>approve(snapshot.ref))));
        row.append(action(tr('إلغاء الدعوة'),()=>act(()=>updateDoc(snapshot.ref,{state:'revoked',updatedAt:serverTimestamp()}))));
        el('familyInvitations').append(row);
      }
    } catch {
      if (valid()) status(tr('إدارة العائلة غير متاحة لهذا الحساب حالياً.'));
    }
  }
  function changeMember(uid, profile) {
    return updateDoc(roster,['members',uid].join('.'),profile ?? deleteField(),
      'updatedAt',serverTimestamp(),'lastChangedUid',uid);
  }
  function transferOwnership(targetUid, targetMember, rosterData) {
    const currentOwnerUid = rosterData.ownerUid;
    const currentOwner = rosterData.members[currentOwnerUid];
    return updateDoc(roster,
      'ownerUid', targetUid,
      'lastChangedUid', targetUid,
      'updatedAt', serverTimestamp(),
      'members.' + targetUid, { ...targetMember, role: 'owner' },
      'members.' + currentOwnerUid, { ...currentOwner, role: 'admin' });
  }
  function approve(ref) {
    return runTransaction(db,async transaction=>{
      const [request,members]=await Promise.all([transaction.get(ref),transaction.get(roster)]);
      const invite=request.data();
      const uid=invite?.recipientUid;
      if (invite?.state!=='requested' || !uid || members.data().members[uid]) throw Error('Invalid invitation');
      transaction.update(roster,'members.'+uid,{name:invite.displayName,role:'member',invitationId:ref.id},
        'updatedAt',serverTimestamp(),'lastChangedUid',uid);
      transaction.update(ref,{state:'approved',updatedAt:serverTimestamp()});
    });
  }
  el('openFamily').onclick=()=>{ open(panel); refresh(); };
  el('closeFamily').onclick=()=>panel.close();
  rename.onsubmit = event => {
    event.preventDefault();
    const user = auth.currentUser;
    const name = clean(el('householdNewName').value);
    if (!user || !allowed() || !name || name.length > 80) return;
    act(async () => {
      await setDoc(settings,{name,updatedAt:serverTimestamp()});
      if (user === auth.currentUser && allowed()) onNameChange(name);
    });
  };
  el('familyCreateInvite').onsubmit=event=>{
    event.preventDefault();
    const user=auth.currentUser;
    if (!user || !allowed()) return;
    const displayName=clean(el('familyName').value);
    const email=clean(el('familyEmail').value).toLowerCase();
    if (!displayName || !email) return;
    if (memberCount >= 10) { status(tr('بلغت العائلة الحد الأقصى للأعضاء.')); return; }
    if (activeInviteEmails.has(email)) { status(tr('توجد دعوة نشطة لهذا البريد بالفعل.')); return; }
    act(async()=>{
      const emailHash=await invitationEmailHash(email);
      if (auth.currentUser!==user || !allowed()) return;
      const ref=doc(invites);
      const batch=writeBatch(db);
      batch.set(ref,{schema:1,email,displayName,state:'pending',recipientUid:null,createdBy:user.uid,
        createdAt:serverTimestamp(),updatedAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+7*86400_000)});
      const marker={inviteId:ref.id,updatedAt:serverTimestamp()};
      batch.set(doc(db,household,'invitationLocks',emailHash),marker);
      batch.set(doc(db,household,'invitationControls','rate'),marker);
      await batch.commit();
      if (!panel.open || auth.currentUser!==user || !allowed()) return;
      el('familyInviteCode').value=ref.id;
      el('familyInviteOutput').hidden=false;
      el('familyCreateInvite').reset();
    });
  };
  el('openFamilyRedeem').onclick=()=>open(el('familyRedeemDialog'));
  el('closeFamilyRedeem').onclick=()=>el('familyRedeemDialog').close();
  const resetRedeem=()=>{ el('familyRedeem').reset(); el('familyRedeemStatus').textContent=''; };
  el('familyRedeemDialog').addEventListener('close',resetRedeem);
  async function respondToInvite(nextState) {
    const user=auth.currentUser;
    if (!user) return;
    const statusBox=el('familyRedeemStatus');
    const code=clean(el('familyRedeemCode').value);
    if (!validCode(code)) {statusBox.textContent=tr('أدخل رمز الدعوة المرسل إليك.');return;}
    try {
      await user.reload();
      if (!user.emailVerified) {statusBox.textContent=tr('أكّد بريدك أولاً ثم حاول مجدداً.');return;}
      await user.getIdToken(true);
      if (auth.currentUser !== user) return;
      await updateDoc(doc(invites,code),{state:nextState,recipientUid:user.uid,updatedAt:serverTimestamp()});
      if (auth.currentUser?.uid===user.uid) {
        statusBox.textContent=tr(nextState==='rejected' ? 'تم رفض الدعوة.' : 'تم إرسال طلب الانضمام. يمكن لمسؤول العائلة اعتماده.');
      }
    } catch { if (auth.currentUser?.uid===user.uid) statusBox.textContent=tr('تعذر قبول الدعوة. تحقق من الرمز ومدته والبريد المرتبط به.'); }
  }
  el('familyRedeem').onsubmit=event=>{ event.preventDefault(); void respondToInvite('requested'); };
  el('rejectInviteBtn').onclick=()=>void respondToInvite('rejected');
  async function verifyEmail() {
    const user=auth.currentUser;
    const output=el('familyRedeemDialog').open?el('familyRedeemStatus'):el('notice');
    if (!user) return;
    try {
      await user.reload();
      if (!user.emailVerified) await sendEmailVerification(user);
      if (auth.currentUser?.uid===user.uid) output.textContent=user.emailVerified?tr('البريد الإلكتروني مؤكّد.'):tr('أرسلنا رابط تأكيد البريد. افتح الرابط ثم ارجع إلى منزل.');
    } catch { if (auth.currentUser?.uid===user.uid) output.textContent=tr('تعذر إرسال رابط التأكيد. حاول لاحقاً.'); }
  }
  el('verifyMemberEmail').onclick=verifyEmail;
  el('verifyInviteEmail').onclick=verifyEmail;
}
