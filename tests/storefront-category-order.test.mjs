import test from 'node:test';
import assert from 'node:assert/strict';
import {orderStoreCategories,productMatchesCategory,orderProductsByCategory,getFeaturedProducts} from '../src/lib/storefrontCategoryOrder.js';
const categories=[{"id":"2","name":"Bebidas","order":"6"},{"id":"1","name":"Xis","order":1},{"id":"3","name":"Cervejas","order":2},{"id":"4","name":"Drinks","order":5},{"id":"5","name":"Oculta","order":0,"isActive":false},{"id":"6","name":"Refrigerantes","order":3},{"id":"7","name":"Energéticos","order":4}];
const products=[{"id":"beer","category":"Cervejas","order":1},{"id":"xis-2","category":"Xis","order":2},{"id":"xis-3","category":"Xis","order":3},{"id":"drink","category":"Drinks","order":4},{"id":"other","category":"Outra","order":5}];
test('ordem administrativa, categorias inativas e ordem numérica',()=>assert.deepEqual(orderStoreCategories(categories).map(c=>c.name),['Xis','Cervejas','Refrigerantes','Energéticos','Drinks','Bebidas']));
test('alteração de ordem refletida sem alterar entrada',()=>{assert.equal(orderStoreCategories(categories.map(c=>c.name==='Bebidas'?{...c,order:-1}:c))[0].name,'Bebidas');assert.equal(categories[0].order,'6')});
test('ordem das categorias aplicada antes da paginação; ordem dos produtos preservada dentro da categoria',()=>assert.deepEqual(orderProductsByCategory(products,categories).map(p=>p.id),['xis-2','xis-3','beer','drink','other']));
test('sem categorias preserva ordem; aceita categorias secundárias',()=>{assert.deepEqual(orderProductsByCategory(products,[]),products);assert.equal(productMatchesCategory({category:'Outra',categories:['Xis']},'Xis'),true)});

test('Destaques não atravessam lojas e excluem inativos/estoque zero',()=>{const list=[{id:'a',storeId:'xisdale',storefrontFeatured:true,stock:1},{id:'b',storeId:'outra',storefrontFeatured:true,stock:5},{id:'c',storeId:'xisdale',storefrontFeatured:true,stock:'0'},{id:'d',storeId:'xisdale',storefrontFeatured:true,isActive:false},{id:'e',storeId:'xisdale',storefrontFeatured:false},{id:'f',storeId:'xisdale',storefrontFeatured:true}];assert.deepEqual(getFeaturedProducts(list,'xisdale').map(p=>p.id),['a','f'])});

test('Destaques conserva a ordem dos produtos e não modifica o catálogo original',()=>{const source=[{id:'z',storeId:'xisdale',storefrontFeatured:true,stock:3,order:2},{id:'a',storeId:'xisdale',storefrontFeatured:true,stock:3,order:1}];assert.deepEqual(getFeaturedProducts(source,'xisdale').map(p=>p.id),['a','z']);assert.deepEqual(source.map(p=>p.id),['z','a'])});
