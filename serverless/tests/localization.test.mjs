import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { english } from '../public/ui-copy.js';
import { readLanguage, saveLanguage, unreadLabel } from '../public/localization.js';

test('all explicit app translation keys have an English equivalent', async () => {
  const files=['app.js','family.js','profiles.js','notifications.js','household-directory.js','scanner.js'];
  for (const file of files) {
    const content=await readFile(new URL('../public/'+file,import.meta.url),'utf8');
    for (const match of content.matchAll(/\btr\(['"]([^'"\n]+)['"]\)/g)) {
      const key=match[1];
      assert.ok(Object.hasOwn(english,key),file+' is missing a translation for '+key);
      assert.doesNotMatch(english[key],/\p{Script=Arabic}/u);
    }
  }
  const template=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  const text=[...template.matchAll(/>([^<>]+)</g)].map(match=>match[1].trim());
  const attributes=[...template.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]+)"/g)].map(match=>match[1]);
  for(const copy of [...text,...attributes].filter(value=>/\p{Script=Arabic}/u.test(value))){
    assert.ok(Object.hasOwn(english,copy),'template is missing a translation for '+copy);
  }
});

test('guest and account preferences are scoped independently and invalid values are ignored', () => {
  const values=new Map();
  const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  assert.equal(readLanguage(storage),null);
  assert.equal(saveLanguage(storage,null,'en'),true);
  assert.equal(saveLanguage(storage,'one','ar'),true);
  assert.equal(saveLanguage(storage,'two','xyz'),false);
  assert.equal(readLanguage(storage),'en');
  assert.equal(readLanguage(storage,'one'),'ar');
  assert.equal(readLanguage(storage,'two'),null);
});

test('Arabic notification copy distinguishes singular, dual and plural', () => {
  assert.equal(unreadLabel(1,false),'الإشعارات، إشعار واحد غير مقروء');
  assert.equal(unreadLabel(2,false),'الإشعارات، إشعاران غير مقروءين');
  assert.equal(unreadLabel(4,false),'الإشعارات، ٤ إشعارات غير مقروءة');
});
