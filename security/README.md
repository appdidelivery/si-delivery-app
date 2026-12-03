# Isolamento entre lojistas — release de segurança (não publicar diretamente)

## Achados e estado
As regras enviadas pelo administrador permitem escrita pública no RTDB e leitura/escrita pública de pedidos/carrinhos no Firestore. Também permitem alteração de lojas, usuários, equipe, estoque e finanças por qualquer conta autenticada. Não há garantia de integridade dos vínculos legados. Nenhuma dessas regras foi alterada em produção por este commit.

## Modelo de acesso proposto
- Vínculo canônico criado exclusivamente via Admin SDK: `velo_access/{uid}/stores/{storeId}`, com active, role e permissions. A concessão/revogação é transacional e precisa de auditoria. Não importar cegamente os campos users.storeId, team, ownerUid ou ownerEmail atuais: podem ter sido adulterados pelas regras antigas.
- Superadmin: custom claims de Auth e e-mail verificado, nunca um campo gravável pelo cliente.
- Operador: acesso limitado por permissões explicitamente concedidas (catalog, orders, customers, finance, team, marketing, analytics, store_settings).
- Cadastro novo: cria vínculo de proprietário no mesmo commit transacional que a loja e o perfil.
- Projeção pública separada: public_stores/{storeId} e subcoleções de produtos/categorias/banners/frete; publicar apenas campos de apresentação validados, sem e-mail de dono, custo, faturamento, tokens, PII ou dados de integração. O frontend legado ainda lê stores/settings/products diretamente.
- Pedidos, carteiras, resgates, CRM, financeiro, equipe e marketing: escritas passam pelo backend autenticado com validação de campos, tenant e regras de negócio. Checkout público deverá usar API com identidade do comprador ou sessão de checkout, preços/estoque calculados no servidor, idempotência e proteção de abuso.
- Motoboy: autenticação ou ticket de entrega emitido pelo servidor, escopado ao pedido/loja e com expiração/revogação; atualização de status e crédito de cashback exclusivamente no backend, com transações. Tracking público: endpoint de projeção mínima autorizado por token de acompanhamento, sem leitura global do pedido. RTDB: negar clientes diretos; backend autorizado publica e entrega localização somente durante a entrega. Não considerar o ID do pedido como autorização.
- Bloquear a ativação do cadastro autônomo enquanto não houver verificação explícita da migração (`VELO_DATA_ISOLATION_VERIFIED=true`), além das variáveis existentes.

## Dependências que impedem publicação imediata
- Home.jsx consulta pedidos por telefone e loja, cria pedidos e altera carteira diretamente. Telefone informado pelo navegador não prova propriedade.
- Tracking.jsx usa onSnapshot de orders, lê stores e atualiza campos de avaliação; usa onValue em tracking.
- DriverPanel.jsx lê orders/settings, escreve status, GPS e cashback diretamente; nome no localStorage não autentica o motoboy.
- AdminLegacy.jsx depende de listeners por storeId, grava equipe via IDs aleatórios, lê dados de clientes e financeiro; revisão de permissões por função e migração dos writes pendentes.
- StoreContext.jsx e telas públicas precisam consumir as projeções; auditar também componentes, funções e APIs independentes (inclusive API de equipe, multiloja, pagamentos, fiscal, WhatsApp).
- Validar os operadores, titulares e superadmins usando fontes administrativas confiáveis, e migrar os membros antes de restringir acesso.
- Revisar também Firebase Auth/Identity Platform e App Check: a proteção Turnstile do formulário não bloqueia por si só criação direta de usuários Auth.
- Verificar logs, alterações anormais e possível exposição de dados; preservar evidências e backups, revisar credenciais e avaliar incidentes/obrigações com equipe responsável. Não presumir vazamento confirmado.

## Ordem obrigatória da implantação
1. Inventariar coleções/campos, salvar regras atuais e backups, identificar fluxos em andamento.
2. Implementar e homologar projeções e APIs, autenticação dos consumidores/motoboys, vínculos revisados, integração do painel e transições de pedidos/cashback.
3. Rodar testes no Firebase Emulator Suite usando dados sintéticos (não o banco de produção); testar também checkout, PDV, fiscal, PIX, cartão, WhatsApp, fidelidade, multiloja e entregas.
4. Validar ambiente de staging isolado, revisar logs, testar usuários legados, ajustar regras conforme os fluxos verificados.
5. Publicar migração coordenada e regras revisadas em janela acordada; monitorar, manter plano de reversão e não reabrir regras inseguras como solução permanente.
6. Somente após verificação efetiva do isolamento, ativar cadastro. Os arquivos security/*.rules são candidatos, NÃO estão referenciados no firebase.json principal.

## Teste das regras
O arquivo security/firestore.rules.test.mjs contém casos de isolamento, usuário não verificado, cliente e acesso público. Use em ambiente de homologação com @firebase/rules-unit-testing, firebase e firebase-tools; execute `firebase emulators:exec --project demo-velo-security --config security/firebase.emulators.json --only firestore "node --test security/firestore.rules.test.mjs"`. Não execute comandos de deploy.
