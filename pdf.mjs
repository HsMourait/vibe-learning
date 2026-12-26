import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dist=fileURLToPath(new URL('./node_modules/pdfjs-dist/',import.meta.url));
async function withPdf(buffer,fn){
  const {PDFParse}=await import('pdf-parse');
  const parser=new PDFParse({data:new Uint8Array(buffer),isEvalSupported:false,
    cMapUrl:path.join(dist,'cmaps')+'/',cMapPacked:true,
    standardFontDataUrl:path.join(dist,'standard_fonts')+'/',
    wasmUrl:path.join(dist,'wasm')+'/'});
  try{return await fn(parser)}finally{await parser.destroy()}
}
export async function indexPdf(buffer){
  return withPdf(buffer,async parser=>{
    const {pages}=await parser.getText();
    if(!pages.length) throw Error('empty');
    // Retain page boundaries even when an entire page consists of images.
    return pages.map(p=>p.text.replaceAll('\f',' ').trim()).join('\f');
  });
}
export function pagesOf(f){
  if(f.pdfIndex===1) return f.text.split('\f');
  return f.text.split(/^第 \d+ 页\r?\n/m).slice(1).map(s=>s.trim());
}
function numeral(s){
  if(/^\d+$/.test(s))return Number(s);
  const digits='零一二三四五六七八九';
  let n=0,d=0;
  for(const a of s){
    if(digits.includes(a))d=digits.indexOf(a);
    else{n+=(d||1)*({十:10,百:100,千:1000}[a]||1);d=0}
  }
  return n+d;
}
export function selectPages(pages,query='',focus){
  const wanted=new Set();
  const q=query.toLowerCase().replace(/chapter\s*(\d+)\b/g,'第$1章').replace(/\s+/g,'');
  const numeric=q.replace(/[一二三四五六七八九十百千零]+(?=页|章|节)/g,numeral);
  for(const m of numeric.matchAll(/(?:第)?(\d+)(?:页?[-–—~～到至]第?(\d+))?页|(?:page|p\.)(\d+)/g)){
    const start=Number(m[1]||m[3]),end=Number(m[2]||start);
    for(let i=start;i<=Math.min(end,pages.length);i++) if(i>0) wanted.add(i);
  }
  if(/(?:\d页|(?:page|p\.)\d)/.test(numeric)) return [...wanted];
  const chapter=numeric.match(/第\d+[章节]/)?.[0];
  if(focus && !chapter)return pages[focus-1]!==undefined?[focus]:[];
  const terms=searchTerms(query);
  const ranked=pages.map((text,i)=>{
    const body=text.toLowerCase().replace(/\s+/g,'');
    const head=body.slice(0,220).replace(/chapter(\d+)/g,'第$1章').replace(/[一二三四五六七八九十百千零]+(?=章|节)/g,numeral);
    const hit=chapter&&head.includes(chapter)&&!head.includes('目录');
    const score=[...terms].reduce((s,w)=>s+(body.includes(w)?1:0),0);
    return {page:i+1,score,hit};
  });
  const first=ranked.find(r=>r.hit);
  if(first){
    const stop=ranked.slice(first.page).find(r=>/第[\d一二三四五六七八九十百]+章/.test(pages[r.page-1].slice(0,80)));
    return ranked.slice(first.page-1,stop?stop.page-1:undefined).map(r=>r.page);
  }
  ranked.sort((a,b)=>b.score-a.score);
  if(ranked[0]?.score){
    const hits=ranked.filter(r=>r.score).slice(0,12).map(r=>r.page);
    // A scanned graph often follows a searchable caption on the previous page.
    if(/图|公式|表格|diagram|chart/.test(q)){
      for(const r of hits.slice(0,3))for(const n of [r+1,r-1]){
        if(pages[n-1]!==undefined&&!pages[n-1].trim()&&!hits.includes(n))hits.push(n);
      }
    }
    return hits;
  }
  return [];
}

export function sparsePages(pages){
  const counts=new Map();
  const clean=pages.map(s=>s.replace(/\s+/g,''));
  for(const s of clean) counts.set(s,(counts.get(s)||0)+1);
  return clean.flatMap((s,i)=>s.length<45||counts.get(s)>1?[i+1]:[]);
}
export async function scanPdf(buffer,pages,signal){
  const sparse=sparsePages(pages);
  if(!sparse.length)return {};
  const {recognize}=await import('./ocr.mjs');
  return withPdf(buffer,parser=>recognize(parser,sparse,signal));
}
export const wholeDocument=q=>/全文|整份|全书|整本|整篇|全部页|所有页|逐页|每一页|通读|全卷|整张试卷|整套|全篇|整册|整个\s*(?:pdf|文档|文件)/i.test(q);
export const pageRequest=q=>/(?:[\d一二三四五六七八九十百零]+\s*[页章]|(?:page|p\.)\s*\d|这页|本页|当前页)/i.test(q);
export function searchTerms(query){
  const q=query.toLowerCase().replace(/讲解|解释|请问|一下|分析|总结|介绍|概括|整理|概述|对比|比较|阅读|提炼|归纳|说说|重点|讲讲|主要|梳理|知识点|概览|讲了|讲的|分别|概念|这篇|读取|一下子|一遍|本书|这本|一份|学习|出题|知识|大意|提纲|列出|什么|资料|有没有|文档|文件|附件|考点|帮我|这个|怎么|根据|这份|相关|关于|题目|中的|是否|可以|内容|试卷|里面|哪个|教材|pdf/g,' ');
  return [...new Set([...(q.match(/[a-z0-9_]{2,}/g)||[]),...[...q.matchAll(/(?=([\u3400-\u9fff]{2}))/g)].map(m=>m[1])])].slice(0,40);
}
export async function pdfContext(files,question,focus,addImage,signal,attached=[]){
  const sources=[],batches=[];
  let batch;
  function add(part,image){
    if(!batch||(image&&batch.images.length>=4)||batch.text.length+part.length>32000){
      batch={images:[],text:''};batches.push(batch);
    }
    if(image){
      batch.images.push(image);
      part+=' 随附第 '+batch.images.length+' 张 PDF 页图';
    }
    batch.text+=part+'\n';
  }
  for(const f of files.filter(f=>f.ext==='pdf')){
    const native=pagesOf(f);
    const pages=native.map((s,i)=>f.ocr?.[i+1]||s);
    const q=files.reduce((s,file)=>s.replaceAll(file.name,''),question);
    const active=f.id===focus?.id;
    const explicit=pageRequest(q);
    const all=wholeDocument(q)&&!explicit;
    const named=question.includes(f.name)||attached.includes(f.id);
    const visual=/图表|插图|截图|公式|图中|框图|看图|页图|原图|版式|表格|示意图|电路图|diagram|chart/i.test(q);
    let selected=selectPages(pages,q,active&&!all?focus.page:null);
    if(all||(!selected.length&&!explicit&&(named||f.requested)&&!searchTerms(q).length))
      selected=pages.map((_,i)=>i+1);
    if(!selected.length&&!explicit&&named&&(!pages.some(s=>s.trim())||attached.includes(f.id)))selected=pages.map((_,i)=>i+1);
    if(!selected.length)continue;
    if(!explicit&&!all&&!named&&!f.requested)selected=selected.slice(0,3);
    const sparse=new Set(sparsePages(native));
    const asImage=n=>visual||!pages[n-1].trim()||(sparse.has(n)&&(explicit||active||pages[n-1].length<45));
    async function collect(parser){
      for(const n of selected){
        signal?.throwIfAborted();
        const label='【'+f.name+' · 第 '+n+' 页 / 共 '+pages.length+' 页】';
        const image=asImage(n);
        if(image){
          const shot=await parser.getScreenshot({partial:[n],desiredWidth:1450,imageBuffer:true,imageDataUrl:false});
          add(label,addImage(shot.pages[0].data,'png'));
        }else{
          const s=pages[n-1];
          for(let pos=0;pos<s.length;pos+=28000)add(label+(f.ocr?.[n]?'（本地 OCR，可能有误）':'')+'\n'+s.slice(pos,pos+28000));
        }
        sources.push({id:f.id,name:f.name,page:n,visual:image,ocr:!image&&!!f.ocr?.[n]});
      }
    }
    if(selected.some(asImage))await withPdf(Buffer.from(f.data,'base64'),collect);
    else await collect();
  }
  if(!sources.length&&files.some(f=>f.ext==='pdf')&&pageRequest(question))
    throw Error('没有读到对应的 PDF 页面，请确认页码或章节后再试。');
  return {sources,batches,text:batches.map(b=>b.text).join('\n')};
}
