const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function load(file, mocks) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'), {
    module, exports:module.exports, require: id => {
      if (id in mocks) return mocks[id];
      if (id === 'crypto') return require(id);
      throw new Error('Unexpected dependency '+id);
    }, console,
  });
  return module.exports;
}
test('guest cart migration is transactional and excludes checkout snapshots', async () => {
  let destroyed=0, saved=0, created=0, transactionCount=0;
  const transaction={LOCK:{UPDATE:'UPDATE'}};
  const row={quantity:2,save:async({transaction:t})=>{assert.equal(t,transaction);saved++;}};
  const merge=load('controllers/verification/cartUtil.js',{
    '../../models/cart':{findOne:async ({where})=>where.productId===1?row:null,create:async()=>created++},
    '../../models/guestCart':{findAll:async()=>[{productId:1,quantity:3},{productId:2,quantity:1}],destroy:async()=>destroyed++},
    '../../models/user':{findByPk:async()=>({id:5})},
    '../../config/database':{transaction:async fn=>{transactionCount++;return fn(transaction);}},
  }).mergeGuestCartToUserCart;
  await merge('snapshot_test',5);
  assert.equal(transactionCount,0);
  await merge('guest_test',5);
  assert.equal(row.quantity,5);assert.equal(saved,1);assert.equal(created,1);assert.equal(destroyed,1);
});
test('unowned thread cannot be read or written', async () => {
  let messageAccess=0;
  const service=load('controllers/user/inAppMessagingController.js',{
    '../../models/messages':{findAll:async()=>messageAccess++,create:async()=>messageAccess++},
    '../../models/threads':{findOne:async()=>null},
    sequelize:{Op:{or:Symbol('or')}},
    '../../config/database':{transaction:async fn=>fn({})},
  });
  let code=200; const res={status(n){code=n;return this;},json(){return this;}};
  const req={user:{email:'customer@example.test',username:'customer'},query:{threadId:'other'},body:{threadId:'other',messageBody:'Hello'}};
  await service.fetchMessagesByThreadId(req,res);assert.equal(code,404);
  await service.sendInAppMessage(req,res);assert.equal(code,404);assert.equal(messageAccess,0);
});
