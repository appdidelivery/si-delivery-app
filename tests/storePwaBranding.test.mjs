import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { storeLogoUrl, VELO_DEFAULT_ICON, storeInstallTheme } from '../src/utils/storeBranding.js';
import { storeInstallMode } from '../src/utils/storeInstallMode.js';
const luisaOrigin = 'https://acailuisa.velodelivery.com.br';
const csiOrigin = 'https://www.convenienciasantaisabel.com.br';
test('identidade visual usa logo cadastrado por loja e fallback Velo neutro', () => {
  const logo = 'https://res.cloudinary.com/example/image/upload/luisa.png';
  assert.equal(storeLogoUrl({storeLogoUrl:logo},'acailuisa',luisaOrigin),logo);
  assert.equal(storeLogoUrl({logoUrl:'/luisa.png'},'acailuisa',luisaOrigin),luisaOrigin+'/luisa.png');
  assert.equal(storeLogoUrl(null,'acailuisa',luisaOrigin),VELO_DEFAULT_ICON);
  assert.equal(storeLogoUrl({storeLogoUrl:'/logo-loja.png'},'acailuisa',luisaOrigin),VELO_DEFAULT_ICON);
  assert.equal(storeLogoUrl({storeLogoUrl:'/logo-loja.png'},'csi',csiOrigin),csiOrigin+'/logo-loja.png');
  assert.equal(storeLogoUrl({storeLogoUrl:'javascript:alert(1)'},'acailuisa',luisaOrigin),VELO_DEFAULT_ICON);
});
test('vitrine e checkout oferecem instalação sem substituir o manifesto por blob', () => {
  const home = readFileSync(new URL('../src/pages/Home.jsx',import.meta.url),'utf8');
  const admin = readFileSync(new URL('../src/pages/AdminLegacy.jsx',import.meta.url),'utf8');
  const vite = readFileSync(new URL('../vite.config.js',import.meta.url),'utf8');
  const install = readFileSync(new URL('../src/components/StoreInstallButton.jsx',import.meta.url),'utf8');
  const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.equal((home.match(/<StoreInstallButton storeName=/g)||[]).length,2);
  assert.match(home,/brandingStoreId === storeId \? storeSettings : null/);
  assert.match(admin,/applyStoreBranding\(brandingStoreId === storeId \? storeStatus : null, storeId\)/);
  assert.match(vite,/manifest:\s*false/);
  assert.match(html,/href="\/manifest\.json(?:\?[^"]*)?"/);
  assert.doesNotMatch(home,/URL\.createObjectURL\(blob\).*manifest/is);
  assert.match(install,/beforeinstallprompt/);
  assert.match(html,/appinstalled/);
  assert.equal(existsSync(new URL('../public/manifest.json',import.meta.url)),false);
  assert.match(vite,/navigateFallback:\s*null/);
  assert.match(install,/mode\.instructions/);
});

test('card premium reflete a cor da loja e a chamada do nicho', () => {
  const luisa = storeInstallTheme({name:'Açaí Luisa',storeNiche:'sweet',useCustomTheme:true,customColor:'#a855f7'});
  assert.equal(luisa.title,'Seu açaí favorito, sempre à mão!');
  assert.equal(luisa.accent,'#a855f7');
  assert.equal(storeInstallTheme({storeNiche:'pizza'}).accent,'#e11d48');
  assert.equal(storeInstallTheme({storeNiche:'burger'}).title,'Seu próximo burger está aqui!');
  assert.equal(storeInstallTheme({storeNiche:'drinks'}).title,'Sua conveniência a um toque!');
  assert.equal(storeInstallTheme({storeNiche:'floricultura'}).accent,'#db2777');
  assert.equal(storeInstallTheme({useCustomTheme:true,customColor:'bad'}).accent,'#2563eb');
  assert.equal(storeInstallTheme({}).accent,'#2563eb');
});
test('texto branco e CTA têm contraste mínimo 4.5 mesmo com cores claras', () => {
  function contrast(hex) {
    const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
    return 1.05/(0.05+values.reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0));
  }
  for (const customColor of ['#ffffff','#ffff00','#f59e0b','#a855f7','#000000','#ff0000','#00ff00']) {
    const theme=storeInstallTheme({useCustomTheme:true,customColor});
    assert.ok(contrast(theme.base)>=4.5);
    assert.ok(contrast(theme.end)>=4.5);
  }
});
test('card premium recebe somente perfil da loja carregada nas duas posições', () => {
  const home=readFileSync(new URL('../src/pages/Home.jsx',import.meta.url),'utf8');
  const card=readFileSync(new URL('../src/components/StoreInstallButton.jsx',import.meta.url),'utf8');
  assert.equal((home.match(/<StoreInstallButton storeName=\{storeSettings.name\} storeProfile=\{storeSettings\} storeId=\{storeId\}/g)||[]).length,2);
  assert.match(card,/storeLogoUrl\(storeProfile, storeId/);
  assert.match(card,/linear-gradient/);
  assert.match(card,/mode\.label/);
});


test('captura precoce do prompt e atualização das duas posições da vitrine', () => {
  const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const script = html.match(/<script id="velo-pwa-install-bootstrap">([\s\S]*?)<\/script>/)[1];
  const window = new EventTarget();
  let changes = 0;
  window.addEventListener('velo-pwa-install-change', () => changes++);
  runInNewContext(script,{window,Event});
  const event = new Event('beforeinstallprompt',{cancelable:true});
  window.dispatchEvent(event);
  assert.equal(event.defaultPrevented,true);
  assert.equal(window.__veloPwaInstall.prompt,event);
  assert.equal(changes,1);
  window.dispatchEvent(new Event('appinstalled'));
  assert.equal(window.__veloPwaInstall.prompt,null);
  assert.equal(window.__veloPwaInstall.installed,true);
  assert.equal(changes,2);
  const card = readFileSync(new URL('../src/components/StoreInstallButton.jsx',import.meta.url),'utf8');
  assert.match(card,/await event\.prompt\(\)/);
  assert.match(card,/if \(!mode\.visible\) return null/);
  assert.match(card,/setHelp\(v => !v\)/);
  assert.doesNotMatch(card,/!ready && !busy/);
});

test('CTA não desaparece sem evento nativo, nem após cancelar a instalação', () => {
  for (const userAgent of ['Android Chrome','iPhone Safari','Android Instagram','iPhone WhatsApp','Windows Chrome','Android; wv)']) {
    const fallback=storeInstallMode({userAgent});
    assert.equal(fallback.visible,true);
    assert.equal(fallback.label,'Instalar aplicativo');
    assert.ok(fallback.instructions.length>40);
    assert.equal(storeInstallMode({userAgent,ready:true}).nativePrompt,true);
  }
  assert.equal(storeInstallMode({installed:true}).visible,false);
  assert.equal(storeInstallMode({busy:true}).label,'Abrindo instalação...');
  assert.match(storeInstallMode({userAgent:'iPhone Safari'}).instructions,/Compartilhar/);
  assert.match(storeInstallMode({userAgent:'Android Chrome'}).instructions,/menu ⋮/);
  assert.match(storeInstallMode({userAgent:'Android Instagram'}).instructions,/Abra esta loja no Chrome/);
  assert.match(storeInstallMode({userAgent:'iPhone WhatsApp'}).instructions,/Abra esta loja no Safari/);
  assert.match(storeInstallMode({platform:'MacIntel',maxTouchPoints:5}).instructions,/Safari/);
});

test('manifest usa somente a marca real e fallback PNG apenas sem logo', async () => {
  for (const n of [192,512]) {
    const png=readFileSync(new URL('../public/velo-pwa-v1-'+n+'.png',import.meta.url));
    assert.equal(png.readUInt32BE(16),n); assert.equal(png.readUInt32BE(20),n);
  }
  const handler=(await import('../server/apiHandlers/manifest.js')).default;
  const run=async (host, profile, asset='', fail=false)=>{
    let body,status; const headers={};
    const res={setHeader(k,v){headers[k]=v},status(n){status=n;return this},json(x){body=x;return this},end(){return this}};
    let tenant;
    await handler({headers:{host},url:'/manifest.json'+(asset?'?asset='+asset:'')},res,async id=>{
      tenant=id;
      if(fail)throw Object.assign(new Error('unavailable'),{code:8});
      return profile;
    });
    return {body,status,headers,tenant};
  };
  const fallback=await run('acailuisa.velodelivery.com.br',{});
  assert.deepEqual(fallback.body.icons.map(x=>x.sizes),['192x192','512x512']);
  const luisa={name:'Açaí Luísa',storeLogoUrl:'https://res.cloudinary.com/example/image/upload/v1/luisa.jpg'};
  const xis={name:'Xis da Lé',storeLogoUrl:'https://res.cloudinary.com/example/image/upload/v2/xis.png'};
  const branded=await run('acailuisa.velodelivery.com.br',luisa);
  assert.equal(branded.tenant,'acailuisa');assert.equal(branded.body.name,'Açaí Luísa');
  assert.equal(branded.body.icons.length,2);
  assert.match(branded.body.icons[0].src,/w_192,h_192/);
  assert.match(branded.body.icons[1].src,/w_512,h_512/);
  assert.ok(branded.body.icons.every(i=>i.src.includes('luisa.jpg')&&!i.src.includes('velo-pwa')));
  const other=await run('xisdale.velodelivery.com.br',xis);
  assert.ok(other.body.icons.every(i=>i.src.includes('xis.png')));
  assert.equal((await run('sacogrande.mercadomv.com.br',luisa)).tenant,'mercadomonteverdesacogrande');
  const external=await run('acailuisa.velodelivery.com.br',{logoUrl:'https://example.org/logo.jpg'});
  assert.deepEqual(external.body.icons,[{src:'https://example.org/logo.jpg',sizes:'any',purpose:'any'}]);
  const favicon=await run('acailuisa.velodelivery.com.br',luisa,'favicon');
  assert.equal(favicon.status,302);assert.match(favicon.headers.Location,/w_64,h_64/);
  const apple=await run('xisdale.velodelivery.com.br',xis,'apple');
  assert.equal(apple.status,302);assert.match(apple.headers.Location,/w_192,h_192.*xis.png/);
  const failed=await run('acailuisa.velodelivery.com.br',null,'',true);
  assert.equal(failed.status,503);assert.equal(failed.headers['Cache-Control'],'no-store');
  const main=await run('app.velodelivery.com.br',luisa);
  assert.equal(main.tenant,undefined);assert.equal(main.body.name,'Velo Delivery');
  const blocked=await run('ng.velodelivery.com.br',luisa);
  assert.equal(blocked.status,410);
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/id="dynamic-favicon" rel="icon" href="\/manifest\.json\?asset=favicon/);
  assert.match(html,/rel="apple-touch-icon" href="\/manifest\.json\?asset=apple/);
});

test('manifest público é encaminhado antes da autenticação A2, inclusive com URL original de rewrite', async () => {
  const api = readFileSync(new URL('../api/index.js',import.meta.url),'utf8');
  const begin = api.indexOf("    const consolidatedPath = req.url.split('?')[0];");
  const end = api.indexOf('    const consolidatedHandlers = {', begin);
  assert.ok(begin >= 0 && end > begin && end < api.indexOf('const publicRoutes = [', begin));
  const route = runInNewContext('(async (req, res, manifestHandler) => {\n' + api.slice(begin, end) + '\nreturn "continue-auth"; })');
  for (const url of ['/manifest.json','/manifest.json?v=20261208-2','/api/manifest']) {
    for (const method of ['GET','HEAD']) {
      const result=await route({url,method,headers:{}},{},()=> 'public-manifest');
      assert.equal(result,'public-manifest');
    }
  }
  let status;
  const res={setHeader(){},status(n){status=n;return this},end(){return 'blocked'}};
  assert.equal(await route({url:'/manifest.json',method:'POST',headers:{}},res,()=>{throw Error('unexpected public handler')}),'blocked');
  assert.equal(status,405);
  for (const url of ['/api/manifest-private','/manifest.json/extra','/api/google-connect','/api/admin']) {
    assert.equal(await route({url,method:'GET',headers:{}},{},()=>{throw Error('unexpected bypass')}),'continue-auth');
  }
});
