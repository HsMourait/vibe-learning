import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog, valid, factory, argsFor} from '../options.mjs';
const model = {slug:'test-a', visibility:'list',supported_reasoning_levels:[{effort:'low'},{effort:'medium'}]};
const list=catalog({models:[model,{...model,slug:'hidden',visibility:'hide'}]});
const choice={model:'test-a',effort:'low',search:'live',timeout:90};

test('visible models, automatic fallback and incompatible levels',()=>{
  assert.deepEqual(list.map(x=>x.id),['','test-a']);
  assert.ok(valid(factory,catalog(null)));
  assert.ok(valid(choice,list));
  for (const patch of [{model:'hidden'},{model:'--help'},{effort:'high'},{timeout:0},{timeout:3601},{timeout:'90'},{search:'on'},{extra:1}])
    assert.equal(valid({...choice,...patch},list),false);
});
test('CLI receives explicit choices, automatic mode omits model, tools false disables search',()=>{
  const args=argsFor(choice,'learn');
  assert.ok(args.includes('--model') && args[args.indexOf('--model')+1]==='test-a');
  assert.ok(args.includes('model_reasoning_effort="low"'));
  assert.ok(args.includes('web_search="live"'));
  assert.deepEqual(argsFor(choice,'research'),args);
  assert.ok(argsFor(choice,'none').includes('web_search="disabled"'));
  assert.ok(!argsFor(factory,'learn').includes('--model'));
});

import {startCodex} from '../codex.mjs';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';

test('Codex timeout stops a running child exactly once', async t=>{
  const exe=process.env.VIBE_LEARNING_CODEX;
  const child=Object.assign(new EventEmitter(),{
    stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill:t.mock.fn()
  });
  const spawn=t.mock.method(childProcess,'spawn',()=>child);
  syncBuiltinESMExports();
  process.env.VIBE_LEARNING_CODEX=process.execPath;
  try {
    const clock=t.mock.method(globalThis,'setTimeout',()=>null);
    const run=startCodex({prompt:'test',cwd:process.cwd(),tools:'learn',options:choice},()=> 'error');
    assert.equal(spawn.mock.callCount(),1);
    assert.ok(spawn.mock.calls[0].arguments[1].includes(choice.model));
    const [stop,delay]=clock.mock.calls[0].arguments;
    assert.equal(delay,90000);
    clock.mock.restore();
    stop();
    assert.equal((await run.done).error,'timeout');
    run.kill();
    assert.equal(child.kill.mock.callCount(),1);
  } finally {
    spawn.mock.restore();
    syncBuiltinESMExports();
    if(exe===undefined) delete process.env.VIBE_LEARNING_CODEX;
    else process.env.VIBE_LEARNING_CODEX=exe;
    child.stdout.end(); child.stderr.end();
  }
});
