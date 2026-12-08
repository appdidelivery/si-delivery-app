import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ACAI_DISTRIBUTIONS,acaiDistributionEnabled,getAcaiDistribution,acaiDistributionName,cartLineKey,sameProductQuantity} from '../src/lib/acaiDistribution.js';
test('opt-in by product in sweet niche only',()=>{
 assert.equal(acaiDistributionEnabled({storeNiche:'sweet'},{acaiDistributionEnabled:true}),true);
 assert.equal(acaiDistributionEnabled({storeNiche:'sweet'},{}),false);
 assert.equal(acaiDistributionEnabled({storeNiche:'pizza'},{acaiDistributionEnabled:true}),false);
});
test('approved choices use same cup and total proportions; labels are canonical',()=>{
 assert.deepEqual(ACAI_DISTRIBUTIONS.map(x=>[x.acai,x.complements]),[[50,50],[70,30],[30,70]]);
 assert.equal(getAcaiDistribution('unknown'),null);
 assert.equal(acaiDistributionName('Açaí 500 ml','more_acai'),'Açaí 500 ml — Montagem: Mais açaí');
});
test('same SKU different distributions are independent lines with shared stock',()=>{
 const a={id:'a',cartItemId:'a-balanced',acaiDistribution:'balanced',quantity:2};
 const b={id:'a',cartItemId:'a-more',acaiDistribution:'more_acai',quantity:1};
 assert.notEqual(cartLineKey(a),cartLineKey(b));assert.equal(sameProductQuantity([a,b,{id:'b',quantity:9}],'a'),3);
 assert.equal(cartLineKey({id:'a'}),'a');
});
test('storefront opens chooser for quick-add; selection is retained by checkout and PDV',()=>{
 const h=readFileSync(new URL('../src/pages/Home.jsx',import.meta.url),'utf8');
 const a=readFileSync(new URL('../src/pages/AdminLegacy.jsx',import.meta.url),'utf8');
 assert.match(h,/acaiDistributionEnabled\(storeSettings,p\) && !getAcaiDistribution/);
 assert.match(h,/acaiDistribution:acaiChoice.id/);
 assert.match(h,/cartLineKey\(item\)/);
 assert.match(h,/items: sanitizedCart/);
 assert.match(a,/acaiDistributionEnabled:form.acaiDistributionEnabled===true/);
 assert.match(a,/acaiDistributionName\(pdvActiveProduct.name,choice.id\)/);
});

test('PDV persists original SKU and verifies shared stock before decrement',()=>{const a=readFileSync(new URL('../src/pages/AdminLegacy.jsx',import.meta.url),'utf8');assert.match(a,/cartItem.originalProductId \|\| cartItem.id/);assert.match(a,/id:item.originalProductId/);assert.match(a,/configuredIds/);});
