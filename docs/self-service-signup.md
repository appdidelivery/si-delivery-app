# Cadastro autônomo de lojistas — homologação

- Rota central: https://app.velodelivery.com.br/cadastro.
- A chave pública Turnstile é entregue pela API somente quando a flag e as configurações estão presentes.
- Nunca enviar senha, telefone, e-mail ou token para analytics, querystring ou logs.
- A criação da conta exige CAPTCHA validado no servidor e limites por IP, telefone e global. A loja só nasce após confirmação do e-mail e transação Firestore (loja, configurações e perfil). A loja inicia fechada.
- Não ativar produção sem confirmar as regras **realmente publicadas** no Firebase: nenhum cliente pode gravar em velo_signup_intents ou velo_signup_limits; nenhum usuário pode criar stores, alterar ownerUid/role/plan/billingStatus ou vincular-se a lojas de terceiros arbitrariamente. Preservar os fluxos legítimos administrativos mediante testes das regras atuais. As regras de produção não estão disponíveis neste repositório.
- Testar cadastro com e-mail controlado, verificação, reentrada, disputa de slug, tentativa de criação em outro tenant, repetição de requisição, rate limit, estoque e checkout dos lojistas existentes.
- Verificar se a política Firebase Authentication/App Check/Identity Platform impede ou limita chamadas diretas à API pública de criação de contas Auth. O CAPTCHA deste fluxo não protege, por si só, o endpoint público do Firebase Auth.
- Configurar WAF/rate limiting na rota /api/onboarding, TTL do campo expireAt da coleção velo_signup_limits, política de retenção dos cadastros pendentes, e monitoramento de erros/custos.
- Validar faturamento e os crons existentes antes de prometer 30 dias grátis. O endpoint registra status teste e trialEndsAt; a cobrança depende do motor existente.
- Variáveis na Vercel: VELO_SELF_SIGNUP_ENABLED (manter false até homologação), VELO_SIGNUP_TURNSTILE_SITE_KEY (pública), VELO_SIGNUP_TURNSTILE_SECRET (secreta), VELO_SIGNUP_RATE_SECRET (secreta, aleatória, >=32 caracteres), VELO_SIGNUP_ORIGIN (origem HTTPS exata). Configurar domínios autorizados no Firebase Authentication e Turnstile. Não compartilhar credenciais.
- Homologar primeiro o app e só depois publicar a landing page. Não alterar as regras ou os domínios das lojas diretamente sem testes.
