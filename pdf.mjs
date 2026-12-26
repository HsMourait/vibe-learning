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
    for(let i=start;i<=Math.min(end,pages.length)&&wanted.size<24;i++) if(i>0) wanted.add(i);
  }
  if(/(?:\d页|(?:page|p\.)\d)/.test(numeric)) return [...wanted];
  const chapter=numeric.match(/第\d+[章节]/)?.[0];
  if(focus && !chapter)return pages[focus-1]!==undefined?[focus]:[];
  const terms=new Set(q.match(/[a-z0-9_]{2,}/g)||[]);
  for(const m of q.matchAll(/(?=([\u3400-\u9fff]{2}))/g)) if(terms.size<40)terms.add(m[1]);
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
    return ranked.slice(first.page-1,stop?stop.page-1:undefined).map(r=>r.page).slice(0,24);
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
  return ranked.slice(0,12).map(r=>r.page);
}

export async function pdfContext(files,question,focus,addImage,signal,attached=[]){
  const pdfs=files.filter(f=>f.ext==='pdf');
  if(!pdfs.length) return {text:'',sources:[]};
  const named=pdfs.filter(f=>question.toLowerCase().includes(f.name.toLowerCase()));
  const open=pdfs.find(f=>f.id===focus?.id);
  if(focus?.id&&!open&&!named.length)throw Error('当前 PDF 已不可用，请重新添加。');
  const multiple=/对比|比较|所有|全部|分别|compare/i.test(question);
  const fresh=pdfs.filter(f=>attached.includes(f.id));
  const targets=named.length?named:multiple?pdfs:fresh.length?fresh:open?[open]:pdfs;
  const choices=targets.map(f=>{
    const pages=pagesOf(f);
    const active=focus?.id===f.id && Number.isInteger(focus.page);
    const selected=selectPages(pages,question.replaceAll(f.name,''),active&&!multiple?focus.page:null);
    const priority=active?3:question.includes(f.name)?2:selected.some(i=>pages[i-1].trim())?0:1;
    return {f,pages,selected,priority};
  }).sort((a,b)=>b.priority-a.priority);
  const sources=[];
  let room=4;
  // Share the visual budget between documents before assigning extra pages.
  for(const c of choices) c.visual=[];
  for(let i=0;i<4&&room;i++)for(const c of choices){
    if(!room||!c.selected[i])continue;
    c.visual.push(c.selected[i]);room--;
  }
  const maxText=Math.floor(42000/files.filter(f=>!f.image).length);
  const sections=[];
  for(const {f,pages,selected,visual} of choices){
    const header='【'+f.name+'，共 '+pages.length+' 页】';
    if(!selected.length){sections.push(header+'未找到指定页码。');continue}
    const parts=[header];
    if(visual.length){
      try {
        await withPdf(Buffer.from(f.data,'base64'),async parser=>{
          const info=await parser.getInfo({parsePageInfo:true,partial:visual});
          for(const n of visual){
            signal?.throwIfAborted();
            const dims=info.pages.find(p=>p.pageNumber===n);
            if(!dims?.height||!dims.width)throw Error('page');
            const scale=Math.min(1500/dims.width,2200/dims.height);
            const shot=await parser.getScreenshot({partial:[n],scale,imageBuffer:true,imageDataUrl:false});
            const index=addImage(shot.pages[0].data,'png');
            parts.push('随附图片 '+index+' 是本文件第 '+n+' 页。');
            sources.push({id:f.id,name:f.name,page:n,visual:true});
          }
        });
      } catch(e) {
        if(signal?.aborted)throw e;
        if(visual.some(n=>!pages[n-1].trim()))throw Error('无法渲染 '+f.name+' 的指定页，请检查文件或换一页。');
        parts.push('部分页图未能读取，只能参考提取文字。');
      }
    }
    const readable=selected.filter(n=>pages[n-1].trim()).slice(0,12);
    const perPage=Math.floor(maxText/Math.max(1,readable.length));
    for(const n of readable){
      const s=pages[n-1];
      parts.push('第 '+n+' 页：'+s.slice(0,perPage)+(s.length>perPage?'（节选）':''));
      if(!sources.some(r=>r.id===f.id&&r.page===n))sources.push({id:f.id,name:f.name,page:n,visual:false});
    }
    sections.push(parts.join('\n'));
  }
  if(!sources.length)throw Error('没有读到对应的 PDF 页面，请确认页码后再试。');
  return {sources,text:sections.join('\n')+'\n以上仅为本次提供的 PDF 页图和文字。结合图表、公式与文字回答，在正文注明依据的文件名和第几页；未提供的内容不要猜测。'};
}
