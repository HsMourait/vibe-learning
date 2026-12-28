import { readFile } from 'node:fs/promises';

// 会话密钥保留在服务进程里。只向浏览器返回公开目录和连接状态。
const sources=[
  ['OPENROUTER','OpenRouter','https://openrouter.ai/api/v1','仅免费 · 自动或指定免费模型','https://openrouter.ai/settings/keys'],
  ['GROQ','Groq','https://api.groq.com/openai/v1','有免费层 · 速率和用量受限','https://console.groq.com/keys'],
  ['GEMINI','Gemini','https://generativelanguage.googleapis.com/v1beta/openai','部分模型有免费层 · 免费内容可能用于改进产品','https://aistudio.google.com/apikey'],
  ['OLLAMA','Ollama','http://127.0.0.1:11434/v1','本机服务 · 请选择已下载的本地模型'],
  ['DEEPSEEK','DeepSeek','https://api.deepseek.com','按量计费 · 可关注 Flash 系列','https://platform.deepseek.com/api_keys'],
  ['QWEN','通义千问','https://dashscope.aliyuncs.com/compatible-mode/v1','中国区 · 按账号与模型计费'],
  ['OPENAI','OpenAI API','https://api.openai.com/v1','API 独立计费 · 不使用 Codex 登录','https://platform.openai.com/api-keys'],
  ['CUSTOM','兼容 API',null,'自定义地址 · 仅使用你信任的服务']
];
function endpoint(base){
  const url=new URL(base);
  const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  if(url.username||url.password||url.search||url.hash||
     !(url.protocol==='https:'||(local&&url.protocol==='http:')))throw Error('地址无效');
  url.pathname=url.pathname.replace(/\/+$/,'')+'/chat/completions';
  return {url,local};
}
export function providers(env = process.env) {
  const routes = new Map();
  for (const [id,name,base] of sources) {
    if(id==='OPENROUTER')continue;
    const models = env['VIBE_'+id+'_MODELS']?.split(',').map(s=>s.trim()).filter(Boolean);
    if(!models?.length)continue;
    const {url,local}=endpoint(base||env.VIBE_CUSTOM_BASE_URL);
    for (const model of models) {
      routes.set(`api:${id}:${model}`, {name:name+' · '+model, model, url, local, key:env[`VIBE_${id}_API_KEY`]});
    }
  }
  routes.set(freeId,freeRoute(env.VIBE_OPENROUTER_API_KEY));
  return routes;
}

const freeId='api:OPENROUTER:openrouter/free';
function freeRoute(key) {
  return {name:'OpenRouter · 仅免费模型',model:'openrouter/free',key,
    url:new URL('https://openrouter.ai/api/v1/chat/completions')};
}

export async function connectFree(value, request=fetch) {
  const key=value?.trim() || routes.get(freeId)?.key;
  if (!key || key.length>512) throw Error('key');
  const r=await request('https://openrouter.ai/api/v1/key',{headers:{Authorization:'Bearer '+key},
    redirect:'error',signal:AbortSignal.timeout(10000)});
  if (!r.ok) throw Error('auth');
  const {data}=await r.json();
  if (!data) throw Error('response');
  const q=data.free_model_daily_requests;
  const route=freeRoute(key);
  if (!routes.has(freeId)) apiModels.push({id:freeId,name:route.name,levels:['auto']});
  for(const [k,r] of routes)if(k.startsWith('api:OPENROUTER:'))routes.set(k,{...r,key});
  routes.set(freeId,route);active.add('OPENROUTER');refreshModels();
  return {id:freeId,remaining:Number.isInteger(q?.remaining)?q.remaining:null};
}

export const routes = providers();
export const apiModels = Array.from(routes, ([id,{name}])=>({id,name,levels:['auto']}));

const original=new Map(routes);
const active=new Set();
function refreshModels(){
  apiModels.splice(0,apiModels.length,...Array.from(routes,([id,r])=>({
    id,name:r.name,levels:['auto'],connected:!!(r.key||r.local),vision:r.vision
  })));
}
refreshModels();
export function providerInfo(){
  return sources.map(([id,name,,hint,link])=>{
    const entries=[...routes].filter(([k])=>k.startsWith('api:'+id+':'));
    return {id,name,hint,link,session:active.has(id),count:entries.filter(([,r])=>r.local||r.key).length};
  });
}
function replaceRoutes(id,list){
  for(const k of routes.keys())if(k.startsWith('api:'+id+':'))routes.delete(k);
  for(const [k,r] of list)routes.set(k,r);
  refreshModels();
}
export function disconnect(id){
  if(!sources.some(s=>s[0]===id))throw Error('provider');
  replaceRoutes(id,[...original].filter(([k])=>k.startsWith('api:'+id+':')));
  active.delete(id);
}
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_~][a-zA-Z0-9_./~:+-]{0,179}$/.test(s);
export async function previewFree(request=fetch){
  const r=await request('https://openrouter.ai/api/v1/models',{redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('catalog');
  return (await r.json()).data.filter(m=>validId(m.id)&&m.id.endsWith(':free')).map(m=>({
    id:m.id,vision:m.architecture?.input_modalities?.includes('image')===true
  }));
}
export async function connectProvider({id,key='',base=''},request=fetch){
  const spec=sources.find(s=>s[0]===id);
  if(!spec||typeof key!=='string'||key.length>1024)throw Error('provider');
  const [,name,fixed]=spec;
  const {url,local}=endpoint(fixed||base);
  // A custom address must never inherit another endpoint's credentials.
  key=key.trim()|| (fixed&&([...routes].find(([k])=>k.startsWith('api:'+id+':'))?.[1].key||process.env['VIBE_'+id+'_API_KEY']))||'';
  if(!local&&!key)throw Error('key');
  const signal=AbortSignal.timeout(20000);
  async function lookup(target,auth=true){
    const r=await request(target,{headers:key&&auth?{Authorization:'Bearer '+key}:{},redirect:'error',signal});
    if(!r.ok)throw Error([401,403].includes(r.status)?'key':'catalog');
    return (await r.json()).data;
  }
  const list=new Map();
  let remaining=null;
  if(id==='OPENROUTER'){
    const account=await lookup('https://openrouter.ai/api/v1/key');
    if(!account)throw Error('key');
    remaining=account.free_model_daily_requests?.remaining;
    list.set(freeId,freeRoute(key));
  }
  const catalog=await lookup(new URL('../models',url),id!=='OPENROUTER');
  if(!Array.isArray(catalog))throw Error('catalog');
  for(const m of catalog){
    const model=m?.id;
    if(!validId(model)||key&&model.includes(key))continue;
    if(id==='OPENROUTER'&&!model.endsWith(':free'))continue;
    if(id!=='OPENROUTER'&&/(?:embedding|moderation|whisper|tts-|dall-e|^text-|^audio-|^gpt-image|sora-|transcribe|rerank)/i.test(model))continue;
    const input=m.architecture?.input_modalities;
    const vision=Array.isArray(input)?input.includes('image'):undefined;
    list.set('api:'+id+':'+model,{name:name+' · '+model,model,key,url,local,vision});
    if(list.size>=500)break;
  }
  if(!list.size)throw Error('empty');
  replaceRoutes(id,list);active.add(id);
  return {first:list.keys().next().value,count:list.size,remaining:Number.isInteger(remaining)?remaining:null};
}

async function imagePart(file) {
  const data = await readFile(file);
  const mime = data[0]===0xff ? 'jpeg' : data[0]===0x89 ? 'png' : 'webp';
  return {type:'image_url', image_url:{url:`data:image/${mime};base64,${data.toString('base64')}`}};
}

export function startApi({prompt,images=[],options,onDelta=()=>{},onStatus=()=>{}}, route) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort('timeout'), options.timeout*1000);
  const fail = message=>({error:'provider_error',message});
  async function request() {
    const {name,model,url,key,local} = route;
    if (!key && !local) return fail(name+' 未配置 API Key，请设置后重启服务。');
    if(images.length&&route.vision===false)return fail('当前模型不支持图片，请选择视觉模型。');
    onStatus(name+' 正在准备讲解…');
    const content = images.length ? [{type:'text',text:prompt}, ...await Promise.all(images.map(imagePart))] : prompt;
    const headers = {'Content-Type':'application/json'};
    if (key) headers.Authorization = 'Bearer '+key;
    const messages = [
      {role:'system',content:'你是中文学习导师。严格按要求输出 JSON，不加代码围栏。图形直接写入回答，不虚构资料、联网或文件操作。'},
      {role:'user',content}
    ];
    const res = await fetch(url,{method:'POST',headers,body:JSON.stringify({model,messages}),
      signal:controller.signal,redirect:'error'});
    if (!res.ok) {
      await res.body?.cancel();
      const hint = [401,403].includes(res.status) ? '请检查密钥与权限' : res.status===429 ? '请检查额度或稍后重试' : '请检查模型名、输入长度及图片支持';
      return fail(`${name} 请求失败（${res.status}），${hint}。`);
    }
    const data = await res.json();
    const choice = data.choices?.[0], text = choice?.message?.content;
    if (choice?.finish_reason==='length') return fail('回答超出模型长度限制，请缩短问题或减少附件。');
    if (typeof text!=='string' || !text.trim()) return fail(name+' 没有返回正文。');
    const u = data.usage;
    const usage = u && {input_tokens:u.prompt_tokens,output_tokens:u.completion_tokens,
      cached_input_tokens:u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens};
    onDelta(text);
    return {text,model:name,reported:validId(data.model)&&(!key||!data.model.includes(key))?data.model:undefined,usage};
  }
  const done = request().catch(()=>{
    const error = controller.signal.reason;
    return error ? {error,message:error==='timeout'?'模型请求超时':'已取消'} : fail('模型连接失败或响应格式异常，请检查服务地址和网络。');
  }).finally(()=>clearTimeout(timer));
  return {done,kill:()=>controller.abort('cancelled')};
}
