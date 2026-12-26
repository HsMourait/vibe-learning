import {indexPdf,pagesOf,pdfContext} from './pdf.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';


const staged=new Map();
const MB=1024*1024;
const formats=new Set('txt md markdown csv tsv json xml yaml yml py js jsx ts tsx html css cpp c h hpp java rs go sql sh ps1 rb php cs kt swift vue mjs toml log pdf docx pptx xlsx png jpg jpeg webp'.split(' '));
const ttl=30*60*1000;
setInterval(()=>{for(const [id,f] of staged) if(Date.now()-f.at>ttl) staged.delete(id)},60000).unref();

async function office(buffer,ext){
  const {unzipSync,strFromU8}=await import('fflate');
  const {DOMParser}=await import('@xmldom/xmldom');
  const match={docx:/^word\/document\.xml$/,pptx:/^ppt\/slides\/slide\d+\.xml$/,xlsx:/^xl\/(sharedStrings|workbook|worksheets\/sheet\d+)\.xml$/}[ext];
  let total=0;
  const files=unzipSync(buffer,{filter:f=>{
    if(!match.test(f.name)) return false;
    if((total+=f.originalSize)>32*MB) throw Error('文档解压后过大');
    return true;
  }});
  function nodes(key,tag){
    if(!files[key]) return [];
    const xml=strFromU8(files[key]);
    if(/<!DOCTYPE/i.test(xml)) throw Error('不支持的 XML');
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    return Array.from(doc.getElementsByTagNameNS('*',tag));
  }
  const shared=nodes('xl/sharedStrings.xml','si').map(n=>n.textContent);
  const sheets=nodes('xl/workbook.xml','sheet').map(n=>n.getAttribute('name'));
  return Object.keys(files).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(k=>{
    const num=k.match(/(\d+)\.xml$/)?.[1];
    if(ext!=='xlsx'){
      const body=nodes(k,'p').map(n=>n.textContent).join('\n');
      return body.trim() && num ? '第 '+num+' 张幻灯片\n'+body : body;
    }
    if(!num) return '';
    const rows=nodes(k,'row');
    if(!rows.length) return '';
    return (sheets[Number(num)-1]||'工作表 '+num)+'\n'+rows.map(row=>
      Array.from(row.getElementsByTagNameNS('*','c')).map(c=>{
        const v=c.getElementsByTagNameNS('*','v')[0]?.textContent;
        const value=c.getAttribute('t')==='s'?shared[Number(v)]:v??c.textContent;
        return (c.getAttribute('r')||'')+'='+value;
      }).join('\t')).join('\n');
  }).join('\n');
}
async function extract(buffer,ext){

  if(['xlsx','pptx','docx'].includes(ext)) return office(buffer,ext);
  if(buffer.includes(0)) throw Error('binary');
  try { return new TextDecoder('utf-8',{fatal:true}).decode(buffer) }
  catch {return new TextDecoder('gb18030',{fatal:true}).decode(buffer)}
}
function meta(f){
  const {name,id,size,image,text}=f;
  return {name,id,size,image,chars:text.length,...(f.ext==='pdf'?{pages:pagesOf(f).length}:{})};
}
export function readPdf(dir,id){
  if(!valid(id))return null;
  let f=staged.get(id);
  if(f?.project&&dir!==f.project)f=null;
  if(!f&&dir){
    const p=path.join(folder(dir),id+'.json');
    if(fs.existsSync(p))f=JSON.parse(fs.readFileSync(p,'utf8'));
  }
  return f?.ext==='pdf'?Buffer.from(f.data,'base64'):null;
}
export async function stage(input){
  const {name,data}=input||{};
  if(typeof name!=='string'||!name||name.length>200||/[\\/\x00-\x1f:]/.test(name)) throw Error('无效文件名');
  const ext=path.extname(name).slice(1).toLowerCase();
  if(!formats.has(ext)) throw Error('暂不支持这种格式，请使用 PDF、DOCX、XLSX、PPTX、图片或文本。');
  if(typeof data!=='string'||!data) throw Error('文件为空');
  const buffer=Buffer.from(data,'base64');
  if(!buffer.length||buffer.length>12*MB) throw Error('文件为空或超过 12 MB');
  const image=['jpg','jpeg','webp','png'].includes(ext);
  let text='';
  if(image){
    const sig=buffer.subarray(0,12).toString('hex');
    if(!(ext==='png'?sig.startsWith('89504e470d0a1a0a'):ext==='webp'?/^52494646.{8}57454250$/.test(sig):sig.startsWith('ffd8ff'))) throw Error('图片格式不匹配');
  } else {
    try{text=ext==='pdf'?await indexPdf(buffer):(await extract(buffer,ext)).trim()}catch{throw Error('无法解析文件，请检查格式、加密状态或文件大小。')}
    if(!text&&ext!=='pdf') throw Error('未找到可读文字。');
    if(text.length>3000000) throw Error('文字超过 300 万字，请分段上传。');
  }
  const item={id:randomUUID(),name,ext,image,data,text,pdfIndex:ext==='pdf'?1:undefined,size:buffer.length,at:Date.now()};
  if([...staged.values(),item].reduce((n,f)=>n+f.size+f.text.length*2,0)>96*MB) throw Error('临时附件空间已满，请移除部分文件。');
  staged.set(item.id,item);
  return meta(item);
}
export function discard(id){staged.delete(id)}
const folder=dir=>path.join(dir,'library');
const valid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
function records(dir){
  if(!fs.existsSync(folder(dir))) return [];
  return fs.readdirSync(folder(dir)).filter(n=>n.endsWith('.json')&&valid(n.slice(0,-5)))
    .map(n=>JSON.parse(fs.readFileSync(path.join(folder(dir),n),'utf8')));
}
export function library(dir){return records(dir).map(meta)}
export function removeFile(dir,id){
  if(!valid(id)) return false;
  const f=path.join(folder(dir),id+'.json');
  if(!fs.existsSync(f)) return false;
  fs.unlinkSync(f);return true;
}
export function contextFor(files,query=''){
  const docs=files.filter(f=>!f.image);
  const budget=Math.floor(42000/Math.max(1,docs.length));
  const terms=[...new Set(query.toLowerCase().match(/[a-z0-9_]+/g)||[])];
  for(const m of query.matchAll(/(?=([\u3400-\u9fff]{2}))/g)) if(!terms.includes(m[1])) terms.push(m[1]);
  return files.filter(f=>f.ext!=='pdf').map(f=>{
    const title='【'+f.name+'】';
    if(f.image) return title+'见随附图片';
    if(f.text.length<=budget) return title+'\n'+f.text;
    const chunks=[];
    for(let n=0;n<f.text.length;n+=1200){
      const s=f.text.slice(n,n+1200),lower=s.toLowerCase();
      chunks.push({n,s,score:terms.slice(0,48).reduce((a,w)=>a+Number(lower.includes(w)),0)});
    }
    const best=chunks.sort((a,b)=>b.score-a.score).slice(0,Math.floor(budget/1200)).sort((a,b)=>a.n-b.n);
    return title+'（仅节选，未提供全文）\n'+best.map(c=>c.s).join('\n…\n');
  }).join('\n');
}
export function resolveFiles(dir,refs=[],query='',storeOnly=false){
  if(!Array.isArray(refs)||refs.length>8) throw Error('每次最多上传 8 个文件。');
  const saved=records(dir);
  const all=new Map(saved.map(f=>[f.id,f]));
  const keep=[];
  for(const ref of refs){
    const f=staged.get(ref?.id);
    if(!f && all.has(ref?.id)) continue;
    if(!f||f.project && f.project!==dir) throw Error('附件已失效，请移除后重新上传。');
    all.set(f.id,f);
    if(ref.keep===true && !saved.some(s=>s.id===f.id)) keep.push(f);
  }
  const files=[...all.values()];
  if(files.length>16||files.reduce((s,f)=>s+f.size,0)>48*MB||files.filter(f=>f.image).length>6)
    throw Error('资料库与本次附件合计最多 16 个文件、48 MB、6 张图，请先移除部分资料。');
  for(const f of keep){
    fs.mkdirSync(folder(dir),{recursive:true});
    const target=path.join(folder(dir),f.id+'.json');
    fs.writeFileSync(target+'.tmp',JSON.stringify(f));
    fs.renameSync(target+'.tmp',target);
    staged.delete(f.id);
  }
  for(const f of files) if(staged.has(f.id)) f.project=dir;
  if(storeOnly) return;
  const paths=[];
  let tmp;
  function clean(){
    for(const p of paths) fs.rmSync(p,{force:true});
    if(tmp) fs.rmdirSync(tmp);
  }
  function addImage(data,ext){
    tmp??=fs.mkdtempSync(path.join(os.tmpdir(),'vl-image-'));
    const p=path.join(tmp,randomUUID()+'.'+ext);
    paths.push(p);
    fs.writeFileSync(p,data);
    return paths.length;
  }
  try{
    for(const f of files.filter(f=>f.image))addImage(Buffer.from(f.data,'base64'),f.ext);
    return {files,addImage,images:paths,text:contextFor(files,query),finish(success){
      if(success) for(const f of files) staged.delete(f.id);
      clean();
    }};
  } catch(e){clean();throw e}
}

export async function resolveQuestion(dir,refs,query,focus,signal){
  const batch=resolveFiles(dir,refs,query);
  try {
    const pdf=await pdfContext(batch.files,query,focus,batch.addImage,signal,refs?.map(x=>x.id));
    return {images:batch.images,text:[batch.text,pdf.text].filter(Boolean).join('\n'),sources:pdf.sources,finish:batch.finish};
  }catch(e){batch.finish(false);throw e}
}
