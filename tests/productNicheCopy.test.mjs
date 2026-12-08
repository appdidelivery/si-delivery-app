import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {productNicheCopy,resolveProductNiche} from '../src/lib/productNicheCopy.js';
test('açaí gets relevant instructions, independent of case/accents and custom color',()=>{
 const c=productNicheCopy({storeNiche:'sweet',useCustomTheme:true},{name:'AÇAÍ 500 ml'});
 assert.match(c.observation,/Granola/);assert.doesNotMatch(c.observation,/maionese/i);assert.equal(c.coldLabel,'Gelado');
 assert.equal(resolveProductNiche({storeNiche:'sweet'},{name:'Brownie'}),'sweet');
});
test('each configured niche has relevant observation and unknown niche remains neutral',()=>{
 for(const [niche,word] of Object.entries({restaurant:'Molho',burger:'Maionese',pizza:'assada',oriental:'Shoyu',natural:'maduras',mercado:'substituir',default:'geladas',drinks:'gelo',floricultura:'presente',bakery:'fatiado',farmacia:'discreta'}))assert.ok(productNicheCopy({storeNiche:niche},{}).observation.includes(word),niche);
 assert.match(productNicheCopy({storeNiche:'unknown'},{}).observation,/preferência/);
 assert.equal(resolveProductNiche({storeNiche:'restaurant'},{category:'Pizzas'}),'pizza');
});
test('storefront and admin reuse centralized copy without altering actual values',()=>{
 const h=readFileSync(new URL('../src/pages/Home.jsx',import.meta.url),'utf8'),a=readFileSync(new URL('../src/pages/AdminLegacy.jsx',import.meta.url),'utf8');
 assert.match(h,/placeholder=\{productNicheCopy\(storeSettings,selectedProduct\).observation\}/);
 assert.match(h,/value=\{itemObservation\}/);
 for(const key of ['search','description','variations','removables','group','option'])assert.ok(a.includes('placeholder={productNicheCopy(storeStatus,form).'+key+'}'));
});
