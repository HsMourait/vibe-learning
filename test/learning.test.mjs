import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {mergeMemory,sumUsage} from '../learning.mjs';
import {selectPages,sparsePages,pdfContext} from '../pdf.mjs';
import {library,resolveQuestion,setMode} from '../attachments.mjs';

test('project progress merges evidence, corrects stale states and ignores malformed responses',()=>{
  const prior='偏好 · 举实例\n复习 · 乘法';
  const merged=mergeMemory(prior,'{"t":"text","md":"答对了"}\n{"t":"memory","掌握":["乘法"],"在学":["除法"]}');
  assert.match(merged,/掌握 · 乘法/);
  assert.match(merged,/偏好 · 举实例/);
  assert.doesNotMatch(merged,/复习/);
  assert.equal(mergeMemory(merged,'broken'),merged);
  assert.equal(mergeMemory(merged,'{"t":"memory","掌握":["无效"]}'),merged);
});
test('multiple calls count cached tokens within inputs and preserve unknown totals',()=>{
  const usage={input_tokens:900,cached_input_tokens:600,output_tokens:30};
  assert.deepEqual(sumUsage([usage,usage]),{input_tokens:1800,cached_input_tokens:1200,output_tokens:60});
  assert.equal(sumUsage([usage,undefined]),undefined);
});
test('no blind page fallback, all pages for long documents and sparse detection',async()=>{
  const pages=Array.from({length:30},(_,i)=>'文档第'+i+'段 '+'经济学'.repeat(500));
  assert.deepEqual(selectPages(pages,'无关问题'),[]);
  assert.deepEqual(sparsePages(['同一页眉','同一页眉',pages[1]]),[1,2]);
  const r=await pdfContext([{id:'a',ext:'pdf',name:'长文.pdf',text:pages.join('\f'),pdfIndex:1}],'通读全文');
  assert.equal(r.sources.length,30);
  assert.ok(r.batches.length>1);
  assert.ok(r.batches.every(b=>!b.images.length));
});
test('automatic, named and disabled material; an open reader does not force sending a page',async t=>{
  fs.mkdirSync('work',{recursive:true});
  const dir=fs.mkdtempSync(path.resolve('work','selection-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'library'));
  const id=randomUUID();
  const pages=Array.from({length:9},(_,i)=>'示例文档'.repeat(20)+i+(i===7?'机械能守恒':''));
  fs.writeFileSync(path.join(dir,'library',id+'.json'),JSON.stringify({id,name:'书.pdf',ext:'pdf',pdfIndex:1,text:pages.join('\f'),size:1000}));
  async function ask(q){
    const r=await resolveQuestion(dir,[],q,{id,page:1});
    r.finish(true);
    return r.sources.map(p=>p.page);
  }
  for(const q of ['42','继续','我已经学过了','资料库中的文件每次都会读取吗','无关内容'])assert.deepEqual(await ask(q),[]);
  assert.deepEqual(await ask('解释机械能守恒'),[8]);
  assert.deepEqual(await ask('请讲解第八页'),[8]);
  assert.deepEqual(await ask('讲解这页'),[1]);
  assert.deepEqual(await ask('通读整份资料'),[1,2,3,4,5,6,7,8,9]);
  assert.equal(setMode(dir,id,'manual'),true);
  assert.equal(library(dir)[0].mode,'manual');
  assert.deepEqual(await ask('第8页'),[]);
  assert.deepEqual(await ask('书.pdf第8页'),[8]);
  assert.equal(setMode(dir,id,'off'),true);
  assert.deepEqual(await ask('第8页'),[]);
  await assert.rejects(ask('书.pdf第8页'),/停用/);
});
