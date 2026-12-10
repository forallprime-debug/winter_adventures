import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const code = await readFile(new URL('../locations-navigation.js', import.meta.url), 'utf8');
const render = code.slice(code.indexOf('function renderScroll()'), code.indexOf('async function startAutoFlight'));

// Simulate compositor scrolling ahead of the JS frame during a cloud flight.
// Artwork must remain pinned regardless of pending wheel/touch inertia.
for (const [progress, top] of [[.3, 0], [.7, -500]]) {
  test(`Cloud flight ${progress}: native scroll cannot shake the pinned artwork`, () => {
    const context = vm.createContext({frame:0, rootScroll:false, geometry:{villageStart:1000,iceRange:500,villageRange:700},
      viewport:{scrollTop:800}, autoFlight:{progress,scrollTop:800}, returnMotion:null,
      settledLocation:'village', cloudOffset:0, cloudsResting:false, visibleProgress:0,
      PULL_FORWARD:.25,PULL_BACK:.75, active:'village', document:{body:{dataset:{}},documentElement:{classList:{toggle(){}}}},
      map:{style:{}},overlay:{dataset:{}},cover:{style:{}},reducedMotion:{matches:false},
      isAtCloudEdge:()=>true,smooth:()=>0,renderClouds(){},renderBrowserLayers(){}});
    vm.runInContext(render, context);
    for (const y of [800, 700, 450, 900]) {
      context.viewport.scrollTop=y;
      vm.runInContext('renderScroll()',context);
      assert.equal(Number.parseFloat(context.map.style.top),top);
    }
  });
}


test('First location clamps overscroll before blank space can be painted', () => {
  const context = vm.createContext({frame:0, rootScroll:false, geometry:{villageStart:1000,iceRange:500,villageRange:700},
    viewport:{scrollTop:3000}, autoFlight:null, returnMotion:null,
    settledLocation:'village', cloudOffset:0, cloudsResting:true, visibleProgress:0,
    PULL_FORWARD:.25,PULL_BACK:.75, active:'village', document:{body:{dataset:{}},documentElement:{classList:{toggle(){}}}},
    map:{style:{}},overlay:{dataset:{}},cover:{style:{}},reducedMotion:{matches:false},
    isAtCloudEdge:()=>false,smooth:()=>0,renderClouds(){},renderBrowserLayers(){}});
  vm.runInContext(render, context);
  vm.runInContext('renderScroll()', context);
  assert.equal(context.viewport.scrollTop,1700);
  assert.equal(context.map.style.top,'-700px');
});

test('Browser mode scrolls the document while keeping map controls viewport-relative', () => {
  const element = {clientWidth:390, getBoundingClientRect:()=>({left:0,top:-200})};
  const root = {scrollHeight:4000,classList:{toggle(){}}};
  const win = {innerHeight:844,scrollY:200,WinterMapPreview:{},scrollTo(options){this.scrollY=options.top;}};
  const context = vm.createContext({window:win, location:{hash:''}, document:{documentElement:root,querySelector:()=>element}});
  vm.runInContext(code.slice(0,code.indexOf("const map =")),context);
  const viewport=win.WinterMapPreview.viewport;
  assert.equal(viewport.element,element);
  assert.equal(viewport.scrollTop,200);
  assert.equal(viewport.clientHeight,844);
  assert.equal(viewport.getBoundingClientRect().top,0);
  viewport.scrollTop=700;
  assert.equal(win.scrollY,700);
});


test('Idle browser map stays at its document origin rather than a sticky viewport', () => {
  const context=vm.createContext({frame:0,rootScroll:true,
    geometry:{villageStart:1000,iceRange:500,villageRange:700},
    viewport:{scrollTop:1300},autoFlight:null,returnMotion:null,settledLocation:'village',
    cloudOffset:0,cloudsResting:true,visibleProgress:0,PULL_FORWARD:.25,PULL_BACK:.75,active:'village',
    document:{body:{dataset:{}},documentElement:{classList:{toggle(){}}}},map:{style:{}},
    overlay:{dataset:{}},cover:{style:{}},reducedMotion:{matches:false},
    isAtCloudEdge:()=>false,smooth:()=>0,renderClouds(){},renderBrowserLayers(){}});
  vm.runInContext(render,context);
  for(const scroll of [1100,1300,1700]) {
    context.viewport.scrollTop=scroll;
    vm.runInContext('renderScroll()',context);
    assert.equal(context.map.style.top,'1000px');
  }
});


test('Document scrolling only moves decorative layers, never Play or the page background', () => {
  const values={},snow={style:{}};
  const context=vm.createContext({document:{body:{style:{setProperty:(k,v)=>{values[k]=v}}},querySelector:()=>snow}});
  vm.runInContext(code.slice(code.indexOf("const snowfall ="),code.indexOf('function renderScroll()')),context);
  for(const y of [0,300,1500]) {
    vm.runInContext(`renderBrowserLayers(${y})`,context);
    assert.equal(snow.style.top,y+'px');
    assert.deepEqual(Object.keys(values),['--map-screen-y']);
  }
});
