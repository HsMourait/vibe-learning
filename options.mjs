import {apiModels,providerInfo} from './providers.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const levels = ['minimal','low','medium','high','xhigh','max','ultra','persistent','none'];
export const factory = {model:'',effort:'medium',search:'cached',timeout:300};
export function catalog(cache) {
  const models = [{id:'', name:'Codex 默认', levels:['low','medium','high','xhigh']}];
  for (const m of Array.isArray(cache?.models) ? cache.models : []) {
    if (m?.visibility !== 'list' || typeof m.slug !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(m.slug)) continue;
    const supported = levels.filter(l=>Array.isArray(m.supported_reasoning_levels) &&
      m.supported_reasoning_levels.some(x=>x?.effort===l));
    if (supported.length) models.push({id:m.slug,name: String(m.display_name || m.slug),levels:supported});
  }
  return models;
}

export function valid(o, models) {
  return !!o && Object.keys(o).length===4 &&
    models.some(m=>m.id===o.model && m.levels.includes(o.effort)) &&
    ['disabled','cached','live'].includes(o.search) &&
    Number.isInteger(o.timeout) && o.timeout>=10 && o.timeout<=3600;
}

let stamp, cached;
export function preferences(saved) {
  const file = path.join(process.env.CODEX_HOME || path.join(os.homedir(),'.codex'),'models_cache.json');
  try {
    const time = fs.statSync(file).mtimeMs;
    if (!cached || time!==stamp) {
      cached=catalog(JSON.parse(fs.readFileSync(file,'utf8')));
      stamp=time;
    }
  } catch { cached=null; }
  const models=[...(cached || catalog(null)), ...apiModels];
  const missing=typeof saved?.model==='string'&&saved.model.startsWith('api:')&&!models.some(m=>m.id===saved.model);
  if(missing)models.push({id:saved.model,name:'待重新连接 · '+saved.model.slice(4),levels:['auto'],connected:false});
  const initial={...factory,effort:process.env.VIBE_LEARNING_EFFORT || factory.effort};
  const defaults = valid(saved,models) ? saved : valid(initial,models) ? initial : factory;
  return {models,providers:providerInfo(),defaults,factory,warning: models.find(m=>m.id===defaults.model)?.connected===false?'默认服务尚未连接，请重新连接或切换模型。':saved && defaults!==saved ? '原设置已不可用，暂用默认值，请重新选择。' :
    !cached ? '未读取到模型列表，暂用 Codex 默认模型。' : ''};
}

export function argsFor(o, tools) {
  return [...(o.model ? ['--model',o.model] : []),
    '-c','web_search='+JSON.stringify(tools==='none'?'disabled':o.search),
    '-c','model_reasoning_effort='+JSON.stringify(o.effort)];
}
