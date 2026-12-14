const {test}=require('node:test');
const assert=require('node:assert/strict');
const {score,totals}=require('./rules');
test('upper and choice',()=>{assert.equal(score([2,2,2,5,6],1),6);assert.equal(score([2,2,2,5,6],6),17);});
test('four of a kind and full house',()=>{assert.equal(score([4,4,4,4,6],7),22);assert.equal(score([4,4,4,2,2],8),16);assert.equal(score([4,4,4,4,4],8),0);assert.equal(score([4,4,4,2,2],7),0);});
test('straights tolerate duplicates only for small straight',()=>{assert.equal(score([1,2,3,4,4],9),15);assert.equal(score([1,2,3,4,4],10),0);assert.equal(score([2,3,4,5,6],10),30);assert.equal(score([1,2,3,4,5],10),30);assert.equal(score([1,2,3,5,6],10),0);});
test('yacht',()=>{assert.equal(score([6,6,6,6,6],11),50);assert.equal(score([6,6,6,6,5],11),0);});
test('bonus threshold and empty entries',()=>{assert.deepEqual(totals(Array(12).fill(null)),{upper:0,bonus:0,total:0});assert.deepEqual(totals([3,6,9,12,15,18,30,null,null,null,null,50]),{upper:63,bonus:35,total:178});assert.equal(totals([2,6,9,12,15,18]).bonus,0);});
