// Experimental test harness ONLY. Not a production encryption format or key protocol.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {test} from 'node:test';
const {subtle}=webcrypto,encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const key=()=>subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const aad=c=>encoder.encode(JSON.stringify(['prototype-v1',c.space,c.record,c.kind,c.revision,c.epoch]));
async function seal(k,context,bytes){
 const iv=webcrypto.getRandomValues(new Uint8Array(12));
 const ciphertext=new Uint8Array(await subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(context),tagLength:128},k,bytes));
 return {iv,ciphertext};
}
const open=(k,context,record)=>subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:aad(context),tagLength:128},k,record.ciphertext);
const context={space:'synthetic-space',record:'synthetic-layout',kind:'layout',revision:1,epoch:1};
test('synthetic workspace bytes round trip; storage copy does not contain the plaintext payload',async()=>{
 const k=await key(),payload=encoder.encode(JSON.stringify({name:'Synthetic private room',items:[{name:'Synthetic item',quantity:2}]}));
 const encrypted=await seal(k,context,payload);
 assert.equal(encrypted.ciphertext.length,payload.length+16);
 assert.equal(Buffer.from(encrypted.ciphertext).includes(Buffer.from(payload)),false);
 assert.deepEqual(new Uint8Array(await open(k,context,encrypted)),payload);
 assert.deepEqual(JSON.parse(decoder.decode(await open(k,context,encrypted))),JSON.parse(decoder.decode(payload)));
 const next=await seal(k,context,payload);
 assert.notDeepEqual(next.iv,encrypted.iv);
 assert.notDeepEqual(next.ciphertext,encrypted.ciphertext);
});
test('wrong key, tampering, nonce changes and cross-context substitution fail closed',async()=>{
 const k=await key(),wrong=await key(),record=await seal(k,context,encoder.encode('synthetic test data'));
 const modified=record.ciphertext.slice();modified[0]^=1;
 const changedIv=record.iv.slice();changedIv[0]^=1;
 await assert.rejects(open(wrong,context,record));
 await assert.rejects(open(k,context,{...record,ciphertext:modified}));
 await assert.rejects(open(k,context,{...record,iv:changedIv}));
 for(const [field,value] of Object.entries({space:'other',record:'other',kind:'photo',revision:2,epoch:2})){
  await assert.rejects(open(k,{...context,[field]:value},record));
 }
 // The old record remains valid under its old context: AEAD does not prevent server replay.
 assert.equal(decoder.decode(await open(k,context,record)),'synthetic test data');
});
test('binary payload stays binary and authenticates without base64 encoding',async()=>{
 const k=await key(),bytes=webcrypto.getRandomValues(new Uint8Array(1024));
 const photoContext={...context,kind:'photo',record:'synthetic-photo'};
 const encrypted=await seal(k,photoContext,bytes);
 assert.deepEqual(new Uint8Array(await open(k,photoContext,encrypted)),bytes);
 await assert.rejects(open(k,context,encrypted));
});
