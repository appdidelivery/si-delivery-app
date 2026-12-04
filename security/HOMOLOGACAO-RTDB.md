# Homologação de segurança RTDB e cadastro — não publicar
     
## Teste local de regressão
Em checkout descartável, instalar as dependências revisadas do projeto e as ferramentas Firebase Emulator Suite e @firebase/rules-unit-testing compatíveis. Não usar credenciais ou dados de produção. Executar:
     
```sh
firebase emulators:exec --project demo-velo-security --config security/firebase.emulators.json --only firestore,database "node --test security/firestore.rules.test.mjs security/database.rules.test.mjs"
```
     
Os testes RTDB verificam o candidato de negação por padrão, não a operação de entrega. Não ativar as regras candidatas em produção antes da substituição dos acessos diretos do cliente e dos testes de ponta a ponta.
     
## Etapas e critérios de aceitação
1. Preservar regras vigentes e backups de ambos os bancos com acesso restrito; revisar logs e alterações anormais, sem assumir incidente confirmado.
2. Inventariar rotas de checkout, pedidos, pagamentos, estoque, tracking, motoboy e integrações; registrar regressões com dados sintéticos.
3. Criar ambiente Firebase independente, sem credenciais de produção. Migrar vínculos de acesso a partir de fontes administrativas verificadas. Migrar cardápio público para projeções com campos explicitamente permitidos.
4. Transferir checkout e mutações sensíveis para APIs autorizadas, com validação de estoque e preços no servidor, idempotência e transações. Criar autorização de entregador restrita ao pedido, expiração e revogação. Entregar ao comprador projeção mínima de rastreio, sem exposição global do pedido ou GPS.
5. Homologar pedidos novos e em andamento, pagamento, cancelamento, cashback, entregas e reconciliação; verificar dois lojistas fictícios, operador revogado e visitante. Não realizar pedidos ou disparos reais.
6. Cloudflare Turnstile: widget de staging separado, host autorizado exato, verificação server-side de hostname/action, token inválido/expirado/reutilizado, falhas de rede e limites. Não copiar segredos de produção para staging. Validar limites de criação direta de contas Firebase Auth e App Check conforme suporte.
7. Planejar migração compatível com clientes em uso; publicar somente após testes e janela aprovada. Monitorar checkout, pagamentos, entrega e erros. Plano de recuperação deve preservar controles de segurança e não restaurar acesso público amplo como solução permanente.
8. Ativar cadastro somente após isolamento comprovado, testes de e-mail, provisionamento, faturamento e antispam. Publicar CTAs por último.
     
## Estado desta alteração
Apenas testes de segurança adicionais e roteiro; não muda runtime, regras publicadas, flags, DNS nem ambiente de produção. Execução no emulador ainda pendente.

## Configuração do staging para cadastro
Criar projeto Firebase dedicado e app Web, com Authentication por e-mail/senha, Firestore e Realtime Database. Não clonar documentos reais. Na Vercel, limitar as variáveis à branch/ambiente de homologação, nunca alterar os valores de produção. Verificar todos os serviços e crons antes de executar qualquer teste.
- Backend: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY correspondentes ao projeto isolado; VELO_SIGNUP_STAGING_PROJECT_ID igual ao projeto.
- Frontend: VITE_VELO_STAGING_FIREBASE=true; VITE_VELO_STAGING_FIREBASE_PROJECT_ID, VITE_VELO_STAGING_FIREBASE_API_KEY, VITE_VELO_STAGING_FIREBASE_AUTH_DOMAIN, VITE_VELO_STAGING_FIREBASE_STORAGE_BUCKET, VITE_VELO_STAGING_FIREBASE_MESSAGING_SENDER_ID, VITE_VELO_STAGING_FIREBASE_APP_ID, VITE_VELO_STAGING_FIREBASE_DATABASE_URL.
- Cadastro: VELO_SIGNUP_ORIGIN deve corresponder ao hostname de staging, widget Turnstile exclusivo, VELO_SIGNUP_RATE_SECRET aleatório e exclusivo; flags VELO_SELF_SIGNUP_ENABLED e VELO_DATA_ISOLATION_VERIFIED permanecem falsas até a verificação real do isolamento.
- Usar somente credenciais no console seguro, sem colar segredos em chat ou código. Impedir integrações externas de disparar mensagens, pagamentos ou eventos de produção.
- A nova rota dedicada e o guard de ambiente foram implementados, mas o build e os testes de ponta a ponta continuam pendentes. Não usar o preview existente para cadastrar contas, pois as configurações antigas ainda apontam para o banco live.
