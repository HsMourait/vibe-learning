import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import {stage,resolveFiles,library,removeFile,contextFor} from '../attachments.mjs';
const data=(name,raw)=>({name,data:Buffer.from(raw).toString('base64')});
test('temporary, persistent, isolated, removable and one-shot',async t=>{
  fs.mkdirSync('work',{recursive:true});
  const dir=fs.mkdtempSync(path.resolve('work','library-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const a=await stage(data('临时.txt','TEMP ONLY'));
  const b=await stage(data('长期.md','STORED'));
  const items=[a,{...b,keep:true}];
  const first=resolveFiles(dir,items);
  assert.match(first.text,/TEMP ONLY/);
  assert.match(first.text,/STORED/);
  assert.deepEqual(library(dir).map(x=>x.name),['长期.md']);
  first.finish(true);
  assert.throws(()=>resolveFiles(dir,[a]));
  const follow=resolveFiles(dir,[]);
  assert.doesNotMatch(follow.text,/TEMP ONLY/);
  assert.match(follow.text,/STORED/);
  assert.equal(library(path.join(dir,'other')).length,0);
  assert.equal(removeFile(dir,b.id),true);
  assert.equal(library(dir).length,0);
});
test('Office document extraction and malformed input',async()=>{
  for(const [name,key,xml] of [
    ['a.docx','word/document.xml','<p><t>中文段落</t></p>'],
    ['a.pptx','ppt/slides/slide1.xml','<p><t>中文段落</t></p>'],
    ['a.xlsx','xl/worksheets/sheet1.xml','<row><c t="inlineStr"><is><t>中文段落</t></is></c></row>']
  ]){
    const file=await stage(data(name,zipSync({[key]:strToU8('<root>'+xml+'</root>')})));
    const a=resolveFiles('work',[file]);
    assert.match(a.text,/中文段落/);a.finish(true);
  }
  for (const name of ['../a.txt','a.exe','bad.jpg','bad.docx','bad.pdf']) await assert.rejects(stage(data(name,'bad')));
});
test('long text can find relevant material beyond the first chunk',()=>{
  assert.match(contextFor([{name:'x',text:'开头'.repeat(50000)+'红色风车的编号是 891'}],'红色风车的编号是什么？'),/891/);
});
