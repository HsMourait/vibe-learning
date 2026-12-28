import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {providers,startApi,connectFree,routes,apiModels,connectProvider,disconnect,previewFree,providerInfo} from '../providers.mjs';

test('免费连接仅返回余量，固定免费模型',async()=>{
  const mock=async()=>({ok:true,json:async()=>({data:{free_model_daily_requests:{remaining:0}}})});
  const result=await connectFree('test-only',mock);
  assert.equal(result.remaining,0);
  assert.equal(routes.get(result.id).model,'openrouter/free');
  assert.ok(!JSON.stringify(apiModels).includes('test-only'));
  await assert.rejects(connectFree('invalid',async()=>({ok:false})));
});

test('多服务商模型隔离和地址校验',()=>{
  const routes=providers({VIBE_QWEN_MODELS:'a,b',VIBE_OLLAMA_MODELS:'a'});
  assert.equal(routes.size,4);
  assert.equal(routes.get('api:OPENROUTER:openrouter/free').key,undefined);
  assert.equal(routes.get('api:OLLAMA:a').url.port,'11434');
  assert.throws(()=>providers({VIBE_CUSTOM_MODELS:'a',VIBE_CUSTOM_BASE_URL:'http://example.org'}));
});

test('兼容接口发送正文、统计用量并支持取消',async t=>{
  let body, path;
  const server=http.createServer(async(req,res)=>{
    let raw='';
    for await(const part of req) raw+=part;
    body=JSON.parse(raw); path=req.url;
    res.end(JSON.stringify({model:'resolved',choices:[{message:{content:'ok'}}],usage:{prompt_tokens:4,completion_tokens:2}}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const route=providers({VIBE_CUSTOM_BASE_URL:`http://127.0.0.1:${server.address().port}/v1/`,VIBE_CUSTOM_MODELS:'example'}).get('api:CUSTOM:example');
  const ask=()=>startApi({prompt:'你好',options:{timeout:10}},route);
  const result=await ask().done;
  assert.equal(result.text,'ok');
  assert.equal(result.reported,'resolved');
  assert.equal(result.usage.input_tokens,4);
  assert.equal(body.model,'example');
  assert.equal(body.messages[1].content,'你好');
  assert.equal(path,'/v1/chat/completions');
  const run=ask(); run.kill();
  assert.equal((await run.done).error,'cancelled');
});

const response=data=>({ok:true,json:async()=>({data})});
test('public preview and authenticated free catalog never include paid routes',async t=>{
  t.after(()=>disconnect('OPENROUTER'));
  const load=async(url,o)=>{
    assert.equal(o.redirect,'error');
    if(String(url).endsWith('/key')){
      assert.equal(o.headers.Authorization,'Bearer secret-token');
      return response({free_model_daily_requests:{remaining:7}});
    }
    assert.equal(o.headers?.Authorization,undefined);
    assert.equal(String(url),'https://openrouter.ai/api/v1/models');
    return response([{id:'example/paid'},{id:'example/chat:free',architecture:{input_modalities:['text']}}]);
  };
  assert.deepEqual(await previewFree(load),[{id:'example/chat:free',vision:false}]);
  const result=await connectProvider({id:'OPENROUTER',key:'secret-token'},load);
  assert.equal(result.remaining,7);
  assert.equal(result.count,2);
  assert.ok(!JSON.stringify([result,providerInfo(),apiModels]).includes('secret-token'));
  const route=routes.get('api:OPENROUTER:example/chat:free');
  const r=await startApi({options:{timeout:10},images:['ignored']},route).done;
  assert.match(r.message,/不支持图片/);
});
test('catalog refresh is atomic and custom hosts cannot borrow existing keys',async t=>{
  t.after(()=>disconnect('CUSTOM'));
  const mock=async(url,o)=>{
    assert.equal(String(url),'https://example.org/v1/models');
    assert.equal(o.headers.Authorization,'Bearer sample');
    return response([{id:'demo'}]);
  };
  await connectProvider({id:'CUSTOM',key:'sample',base:'https://example.org/v1'},mock);
  await assert.rejects(connectProvider({id:'CUSTOM',base:'https://other.example/v1'},mock),/key/);
  await assert.rejects(connectProvider({id:'CUSTOM',base:'http://other.example/v1',key:'x'},mock));
  assert.equal(routes.get('api:CUSTOM:demo').url.hostname,'example.org');
  disconnect('CUSTOM');
  assert.equal(routes.has('api:CUSTOM:demo'),false);
});
test('preset providers use fixed destinations and discard irrelevant models',async()=>{
  for(const [id,host] of [['GEMINI','generativelanguage.googleapis.com'],['GROQ','api.groq.com'],['OLLAMA','127.0.0.1']]){
    try{
      const result=await connectProvider({id,key:'test-secret',base:'https://other.example/v1'},async url=>{
        assert.equal(url.hostname,host);
        return response([{id:'demo-chat'},{id:'text-embedding-3'}]);
      });
      assert.equal(result.count,1);
    }finally{disconnect(id)}
  }
});
