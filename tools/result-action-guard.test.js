import test from 'node:test';
import assert from 'node:assert/strict';
import {guardResultActions} from '../result-action-guard.js';
test('Results require a fresh gesture after the gameplay transition',()=>{
 let time=0;const listeners={};
 const root={addEventListener:(type,fn)=>listeners[type]=fn,removeEventListener:type=>delete listeners[type]};
 const stop=guardResultActions(root,{now:()=>time});
 const click=(detail=1)=>{let blocked=false;listeners.click({detail,preventDefault(){blocked=true},stopImmediatePropagation(){}});return blocked};
 listeners.pointerdown();assert.equal(click(),true);
 time=1100;assert.equal(click(),true,'a held gameplay touch cannot dismiss results');
 listeners.pointerdown();assert.equal(click(),false,'a new intentional tap works');
 assert.equal(click(0),false,'keyboard activation remains available');
 stop();assert.deepEqual(listeners,{});
});
