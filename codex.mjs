import {argsFor} from './options.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

export const useCodex = process.env.VIBE_LEARNING_BACKEND
  ? process.env.VIBE_LEARNING_BACKEND === 'codex' : process.platform === 'win32';

export function codexPath(env = process.env) {
  const npm = path.join(env.APPDATA || '', 'npm');
  const dirs = [npm, ...(env.PATH || env.Path || '').split(path.delimiter)].filter(path.isAbsolute);
  const target = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  const files = env.VIBE_LEARNING_CODEX ? [env.VIBE_LEARNING_CODEX] : dirs.flatMap(dir => [
    path.join(dir,'node_modules','@openai','codex','node_modules','@openai','codex-win32-'+process.arch,'vendor',target+'-pc-windows-msvc','bin','codex.exe'),
    path.join(dir, process.platform === 'win32' ? 'codex.exe' : 'codex')
  ]);
  const file = files.find(f => path.isAbsolute(f) && fs.statSync(f,{throwIfNoEntry:false})?.isFile());
  if (!file) throw Error('找不到 Codex CLI，请用 VIBE_LEARNING_CODEX 指定 codex.exe 的完整路径。');
  return file;
}

export function startCodex({prompt,cwd,tools,options,images=[],onDelta=()=>{},onStatus=()=>{}}, classify) {
  const args = ['exec','--json','--ephemeral','--ignore-user-config','--skip-git-repo-check',
    '--sandbox','read-only','--disable','shell_tool','--disable','apps','--disable','plugins',
    '--disable','multi_agent','-c','approval_policy="never"',...argsFor(options,tools),...images.flatMap(p=>['--image',p]),'-'];
  let child,usage;
  try { child = spawn(codexPath(),args,{cwd,windowsHide:true,stdio:'pipe'}); }
  catch(e) { return {done:Promise.resolve({error:'no_cli',message:e.message}),kill(){}}; }
  let resolve, finished=false, text='', failure='', diagnostic='';
  const done = new Promise(r=>{resolve=r});
  const finish = result => {
    if (finished) return;
    finished=true;
    clearTimeout(timer);
    resolve(result);
  };
  function stop(error) {
    if (finished) return;
    finish({error,message:error==='cancelled'?'已取消':'等待 Codex 超时'});
    child.kill();
  }
  const timer=setTimeout(()=>stop('timeout'),options.timeout*1000);
  child.on('error',e=>finish({error:'no_cli',message:e.message}));
  child.stdin.on('error',e=>{ diagnostic=e.message; });
  child.stderr.setEncoding('utf8').on('data',s=>{diagnostic=(diagnostic+s).slice(-1000)});
  createInterface({input:child.stdout}).on('line',line=>{
    if (finished) return;
    let e;
    try { e=JSON.parse(line); } catch { return; }
    if (e.type==='turn.started') onStatus('Codex 正在准备讲解…');
    if (e.type==='item.started' && e.item?.type==='web_search') onStatus('正在查找资料…');
    if (e.type==='item.completed' && e.item?.type==='agent_message' && e.item.phase!=='commentary') text=e.item.text || '';
    if (e.type==='turn.failed' || e.type==='error') failure=e.error?.message || e.message || 'Codex 请求失败';
    if (e.type==='turn.completed') { failure=''; usage=e.usage; }
  });
  child.on('close',code=>{
    if (finished) return;
    if (code!==0 || failure || !text.trim()) {
      const message=String(failure || diagnostic || 'Codex 没有返回正文').slice(-500);
      finish({error:classify(message),message});
      return;
    }
    onDelta(text);
    finish({text,usage,model:options.model || 'Codex 默认'});
  });
  child.stdin.end('你是中文学习页面的导师。严格遵守题目中的输出格式，只输出所需 JSON，不要代码围栏。不能执行命令、读写本地文件或虚构资料。图形直接写入回答。\n\n'+prompt);
  return {done,kill:()=>stop('cancelled')};
}
