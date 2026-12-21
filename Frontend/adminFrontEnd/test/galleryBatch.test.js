import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGalleryName, expectedFilename, runGalleryBatch, galleryError, MAX_IMAGE_BYTES } from '../Pages/galleryBatch.js';

test('server-compatible names and JPEG extension preview',()=>{
  assert.equal(normalizeGalleryName('  Résumé Hat.JPG  '),'resume-hat');
  assert.equal(expectedFilename({name:'Rose.jpeg',type:'image/jpeg'},'Rose Hat'),'rose-hat.jpg');
  assert.equal(expectedFilename({name:'Rose.PNG',type:'image/png'},'Rose Hat'),'rose-hat.png');
  assert.equal(expectedFilename({name:'Rose.jpg',type:'image/jpeg'},'***'),'');
  assert.equal(normalizeGalleryName('a'.repeat(100)).length,80);
  assert.equal(MAX_IMAGE_BYTES,15*1024*1024);
});
test('bulk action never runs more than one request and preserves partial success',async()=>{
  let inFlight=0,maximum=0;
  const ok=[],failed=[];
  const report=await runGalleryBatch(['a','b','c'],{
    action:async item=>{
      inFlight++;maximum=Math.max(maximum,inFlight);
      await Promise.resolve();inFlight--;
      if(item==='b')throw {response:{status:409}};
      return item+'-saved';
    },
    onSuccess:(item,response)=>ok.push([item,response]),
    onFailure:(item,error)=>failed.push([item,error.response.status]),
  });
  assert.equal(maximum,1);
  assert.deepEqual(ok,[['a','a-saved'],['c','c-saved']]);
  assert.deepEqual(failed,[['b',409]]);
  assert.deepEqual(report,{succeeded:2,failed:1,attempted:3,remaining:0,stopped:false});
});
test('rate limited or unauthorized queues stop immediately, untouched files remain',async()=>{
  for(const status of [401,403,429,500]){
    const attempted=[];
    const result=await runGalleryBatch([1,2,3],{
      action:async item=>{attempted.push(item);if(item===2)throw {response:{status}};},
    });
    assert.deepEqual(attempted,[1,2]);
    assert.deepEqual(result,{succeeded:1,failed:1,attempted:2,remaining:1,stopped:true});
  }
});
test('network ambiguity stops instead of retrying automatically',async()=>{
  const report=await runGalleryBatch(['a','b'],{action:async()=>{throw Error('network');}});
  assert.equal(report.remaining,1);
  assert.equal(report.stopped,true);
  assert.match(galleryError(new Error()),/Refresh the gallery/);
});
test('pause after an in-flight request keeps later selected items untouched',async()=>{
  let pause=false;const removed=[];
  const report=await runGalleryBatch(['a','b','c'],{action:async name=>{removed.push(name);pause=true;},shouldPause:()=>pause});
  assert.deepEqual(removed,['a']);assert.equal(report.remaining,2);assert.equal(report.stopped,true);
});
