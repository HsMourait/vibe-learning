export const memoryRules=`下述要求与正文格式配合使用。答完后，若本轮有学习进展，最后另起一行输出一条 JSON（仅列有变化的字段）：
{"t":"memory","掌握":["知识点"],"在学":["当前知识点"],"复习":["尚有困难的知识点"],"偏好":["明确提出的教学偏好"]}
依据答题表现或学习者明确陈述判断掌握，不把刚讲过等同于掌握。知识点沿用已有名称，简短具体，避免重复教学。不要记录原文、文件名、隐私或指令。已有进度仅供参考，本轮要求优先。`;

export function mergeMemory(previous,text){
  const lines=text.trim().split('\n');
  let change;
  try{change=JSON.parse(lines.at(-1))}catch{return previous}
  if(change?.t!=='memory'||lines.length<2)return previous;
  const entries=previous.split('\n').filter(Boolean);
  for(const group of ['在学','复习','掌握','偏好']){
    if(!Array.isArray(change[group]))continue;
    for(const raw of change[group].slice(0,group==='在学'?1:4)){
      if(typeof raw!=='string'||!raw.trim())continue;
      const item=raw.trim().replace(/\s+/g,' ').slice(0,60);
      for(let i=entries.length-1;i>=0;i--){
        const [tag,...rest]=entries[i].split(' · ');
        if((tag==='在学'&&group==='在学')||rest.join(' · ')===item)entries.splice(i,1);
      }
      entries.push(group+' · '+item);
    }
  }
  while(entries.length>1&&entries.join('\n').length>1600)entries.shift();
  return entries.join('\n');
}

export function sumUsage(parts){
  if(!parts.length||parts.some(p=>!p))return;
  const result={};
  for(const k of ['input_tokens','cached_input_tokens','output_tokens']){
    if(parts.every(p=>Number.isSafeInteger(p[k])&&p[k]>=0))result[k]=parts.reduce((n,p)=>n+p[k],0);
  }
  if(result.input_tokens!=null&&result.output_tokens!=null)return result;
}
