// UI copy only: never changes price, stock or product configuration.
const generic=['Ex: Alguma preferência sobre este produto?','produto, tamanho ou modelo','Descreva o produto, tamanho e características.','Tamanho, modelo, cor','Itens que podem ser retirados','Escolha uma opção','Opção adicional','Produto','Produto disponível.','Produto com tamanho e características','Informe as características reais e o conteúdo da embalagem.'];
const profiles={
 acai:['Ex: Granola à parte, sem banana, cobertura separada...','açaí 500 ml com morango','Açaí 500 ml com frutas e complementos à escolha.','300 ml, 500 ml, 700 ml','Banana, granola, leite em pó','Escolha os complementos','Leite em pó extra','Açaí','Açaí no copo.','Açaí 500 ml com frutas e complementos','Açaí servido no copo de 500 ml. Escolha frutas e complementos disponíveis.'],
 sweet:['Ex: Cobertura à parte, embalagem separada...','bolo de chocolate, brownie','Sobremesa de chocolate com cobertura.','Chocolate, morango, baunilha','Cobertura, castanhas, calda','Escolha a cobertura','Calda extra','Bolo','Bolo de chocolate.','Bolo de chocolate com cobertura','Descreva o tamanho, sabor e cobertura disponíveis.'],
 restaurant:['Ex: Molho à parte, sem cebola, carne ao ponto...','prato executivo com frango','Prato executivo com frango e acompanhamentos.','Pequeno, médio, grande','Cebola, salada, molho','Escolha o acompanhamento','Porção extra de arroz','Prato feito','Almoço.','Prato executivo com frango grelhado','Informe a proteína e os acompanhamentos incluídos.'],
 burger:['Ex: Maionese à parte, sem cebola, sem picles...','hambúrguer artesanal, xis','Hambúrguer artesanal com queijo e salada.','Simples, duplo, triplo','Cebola, picles, maionese','Escolha o molho','Bacon extra','Hambúrguer','Lanche artesanal.','Hambúrguer artesanal com queijo','Descreva o pão, a carne e os ingredientes incluídos.'],
 pizza:['Ex: Sem cebola, bem assada, borda à parte...','pizza de calabresa','Pizza de calabresa com queijo e molho.','Pequena, média, grande','Cebola, azeitona, orégano','Escolha a borda','Borda recheada','Pizza','Pizza sabor calabresa.','Pizza de calabresa tamanho grande','Informe tamanho, sabor e ingredientes.'],
 oriental:['Ex: Shoyu à parte, sem cebolinha, sem wasabi...','combinado de sushi','Combinado de sushi com peças variadas.','10 peças, 20 peças, 30 peças','Cebolinha, gergelim, cream cheese','Escolha o molho','Shoyu extra','Sushi','Combinado japonês.','Combinado de sushi 20 peças','Informe quantidade e tipos de peças incluídas.'],
 natural:['Ex: Frutas mais maduras, verduras separadas...','banana prata, alface','Frutas selecionadas conforme disponibilidade.','500 g, 1 kg','Itens da cesta que podem ser retirados','Escolha o tamanho','Fruta adicional','Banana','Banana fresca.','Banana prata 1 kg','Informe variedade, peso e unidade de venda.'],
 mercado:['Ex: Separar produtos frágeis, não substituir itens...','arroz 5 kg, leite 1 L','Produto com marca e peso da embalagem.','500 g, 1 kg','Itens que podem ser retirados','Escolha a embalagem','Unidade adicional','Arroz','Arroz branco.','Arroz branco 5 kg','Informe marca, tipo e peso da embalagem.'],
 default:['Ex: Enviar bebidas bem geladas, separar itens frágeis...','refrigerante 2 L, salgadinho','Produto com marca, volume e embalagem.','350 ml, 600 ml, 1 L','Itens que podem ser retirados','Escolha o tamanho','Unidade adicional','Refrigerante','Bebida.','Refrigerante 2 L','Informe sabor, marca e volume da embalagem.'],
 drinks:['Ex: Bebidas geladas, gelo separado...','refrigerante 350 ml, água 500 ml','Bebida com volume e embalagem.','350 ml, 600 ml, 1 L','Itens do combo que podem ser retirados','Escolha a bebida','Gelo extra','Bebida','Bebida em lata.','Refrigerante em lata 350 ml','Informe sabor, volume e embalagem.'],
 floricultura:['Ex: Embalagem para presente, cartão separado...','buquê de rosas','Buquê com flores e embalagem para presente.','Pequeno, médio, grande','Itens que podem ser retirados','Escolha a embalagem','Cartão adicional','Buquê','Flores.','Buquê de rosas com embalagem','Informe quantidade, tipo de flores e embalagem.'],
 bakery:['Ex: Pão fatiado, embalagem separada...','pão integral, croissant','Pão integral fatiado.','Unidade, 500 g, 1 kg','Cobertura, recheio','Escolha o recheio','Recheio extra','Pão','Pão integral.','Pão integral fatiado 500 g','Informe tipo, peso e ingredientes.'],
 farmacia:['Ex: Embalagem discreta, separar os produtos...','sabonete, creme hidratante','Informe apresentação e conteúdo da embalagem.','100 ml, 200 ml','Itens que podem ser retirados','Escolha a apresentação','Unidade adicional','Sabonete','Sabonete.','Sabonete em barra 90 g','Informe marca e conteúdo da embalagem.']
};
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function resolveProductNiche(store,product){
 const niche=normalize(store?.storeNiche);
 const category=normalize([product?.name,product?.category,...(Array.isArray(product?.categories)?product.categories:[])].join(' '));
 if (/\bacai\b/.test(category)|| (niche==='sweet'&&product?.acaiDistributionEnabled===true))return 'acai';
 if (/\b(pizza|pizzas)\b/.test(category)&&['restaurant','burger','default','custom',''].includes(niche))return 'pizza';
 if (/\b(hamburguer|hamburgueres|xis|burguer|burger)\b/.test(category)&&['restaurant','default','custom',''].includes(niche))return 'burger';
 return Object.hasOwn(profiles,niche)?niche:'generic';
}
export function productNicheCopy(store,product){
 const key=resolveProductNiche(store,product);
 const [observation,search,description,variations,removables,group,option,weakTitle,weakDescription,strongTitle,strongDescription]=profiles[key]||generic;
 return {observation,search:'Ex: '+search,description:'Ex: '+description,variations:'Ex: '+variations,removables:'Ex: '+removables,group:'Ex: '+group,option:'Ex: '+option,weakTitle,weakDescription,strongTitle,strongDescription,coldLabel:key==='acai'||key==='sweet'?'Gelado':'Refrigerado'};
}
