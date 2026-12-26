import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectPages,pagesOf,pdfContext} from '../pdf.mjs';
import {stage,resolveQuestion,readPdf,removeFile,library} from '../attachments.mjs';
import fs from 'node:fs';
import path from 'node:path';

test('page numbers, chapter names and text matching; older library records',()=>{
  const pages=pagesOf({text:'第 1 页\n目录\n第 2 页\n第二章 浮力\n第 3 页\n密度与压强\n第 4 页\n'});
  assert.equal(pages.length,4);
  assert.deepEqual(selectPages(pages,'讲解第 3 到 4 页'),[3,4]);
  assert.equal(selectPages(pages,'解释第二章')[0],2);
  assert.equal(selectPages(pages,'解释一下压强')[0],3);
  assert.equal(selectPages(pages,'这是什么',4)[0],4);
  assert.deepEqual(selectPages(pages,'第2页和第4页'),[2,4]);
  assert.deepEqual(selectPages(pages,'第 12 页'),[]);
});

// Minimal self-contained PDF with a vector-only page and no text layer.
function diagram(count=1){
  const stream='0 0 1 rg 20 20 100 90 re f\n';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids ['+Array.from({length:count},(_,i)=>(i?i+4:3)+' 0 R').join(' ')+'] /Count '+count+' >>',
    '<< /Type /Page /Parent 2 0 R /Resources << >> /MediaBox [0 0 200 150] /Contents 4 0 R >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
  while(objects.length<count+3)objects.push(objects[2]);
  let s='%PDF-1.4\n',xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
  objects.forEach((o,i)=>{xref+=String(s.length).padStart(10,'0')+' 00000 n \n';s+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
  return Buffer.from(s+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+s.length+'\n%%EOF').toString('base64');
}
test('visual-only PDF can be read, rendered, cited and cleaned up',async t=>{
  fs.mkdirSync('work',{recursive:true});
  const dir=fs.mkdtempSync(path.resolve('work','pdf-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const f=await stage({name:'蓝色.pdf',data:diagram()});
  assert.equal(f.pages,1);
  assert.equal(readPdf(null,f.id).toString('base64'),diagram());
  const q=await resolveQuestion(dir,[f],'解释第1页');
  assert.match(q.text,/蓝色.pdf/);
  assert.equal(q.sources[0].page,1);
  assert.equal(fs.readFileSync(q.images[0]).subarray(1,4).toString(),'PNG');
  q.finish(true);
  assert.ok(!fs.existsSync(q.images[0]));
  assert.equal(readPdf(null,f.id),null);
  const b=await stage({name:'资料.pdf',data:diagram()});
  const r=await resolveQuestion(dir,[{...b,keep:true}],'讲解');
  r.finish(true);
  assert.equal(library(dir)[0].pages,1);
  assert.ok(readPdf(dir,b.id));
  assert.equal(readPdf(dir,'../bad'),null);
  assert.equal(readPdf(path.join(dir,'other'),b.id),null);
  assert.ok(removeFile(dir,b.id));
  assert.equal(readPdf(dir,b.id),null);
});

test('named PDF takes precedence over a different open reader; out-of-range cannot silently select another',async t=>{
  fs.mkdirSync('work',{recursive:true});
  const dir=fs.mkdtempSync(path.resolve('work','multi-pdf-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const a=await stage({name:'甲.pdf',data:diagram()});
  const b=await stage({name:'乙.pdf',data:diagram()});
  const first=await resolveQuestion(dir,[{...a,keep:true},{...b,keep:true}],'讲解《乙.pdf》第1页',{id:a.id,page:1});
  first.finish(true);
  assert.deepEqual(first.sources.map(s=>s.id),[b.id]);
  await assert.rejects(resolveQuestion(dir,[],'讲解《甲.pdf》第9页'),/页码/);
  const third=await stage({name:'本次.pdf',data:diagram()});
  const single=await resolveQuestion(dir,[third],'请介绍附件',{id:a.id,page:1});
  single.finish(true);
  assert.deepEqual(single.sources.map(s=>s.id),[third.id]);
  const both=await resolveQuestion(dir,[],'对比甲.pdf和乙.pdf');
  both.finish(true);
  assert.equal(both.images.length,2);
});

test('nine scanned pages can be read by number, as OCR or in visual batches',async()=>{
  const f={id:'book',ext:'pdf',name:'插图.pdf',data:diagram(9),text:'\f'.repeat(8),pdfIndex:1,ocr:{}};
  for(let i=1;i<=9;i++)f.ocr[i]='识别文字'.repeat(20)+(i===8?'惯性定律':'');
  let n=0;
  const image=()=>++n;
  const byNumber=await pdfContext([f],'读第8页',null,image);
  assert.deepEqual(byNumber.sources.map(p=>p.page),[8]);
  assert.equal(n,1);
  const byText=await pdfContext([f],'解释惯性定律',null,image);
  assert.equal(byText.sources[0].ocr,true);
  assert.equal(n,1);
  const full=await pdfContext([f],'逐页说明图表',null,image);
  assert.deepEqual(full.batches.map(b=>b.images.length),[4,4,1]);
  assert.deepEqual(full.sources.map(p=>p.page),[1,2,3,4,5,6,7,8,9]);
});
