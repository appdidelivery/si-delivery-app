// Installability is browser-controlled; the storefront CTA remains available for guidance.
export function storeInstallMode({ installed = false, ready = false, busy = false, userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (installed) return { visible: false, label: '', instructions: '' };
  const ios = /iPad|iPhone|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const embedded = /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|; wv\)/i.test(userAgent);
  const android = /Android/i.test(userAgent);
  let instructions;
  if (embedded) instructions = ios
    ? 'Abra esta loja no Safari pelo menu do aplicativo. Depois toque em Compartilhar e em Adicionar à Tela de Início.'
    : 'Abra esta loja no Chrome pelo menu do aplicativo. Depois abra o menu ⋮ e escolha Instalar aplicativo ou Adicionar à tela inicial, se disponível.';
  else if (ios) instructions = 'No Safari, toque em Compartilhar e em Adicionar à Tela de Início. Se estiver em outro navegador, procure essa opção ou abra a loja no Safari.';
  else if (android) instructions = 'No Chrome, abra o menu ⋮ e escolha Instalar aplicativo ou Adicionar à tela inicial, se disponível. Se não aparecer, tente abrir a loja no Chrome.';
  else instructions = 'No menu do navegador, procure Instalar aplicativo, Adicionar à tela inicial ou Criar atalho, se disponível. Você também pode abrir esta loja no Chrome do celular ou no Safari do iPhone.';
  return { visible: true, label: busy ? 'Abrindo instalação...' : 'Instalar aplicativo', instructions, nativePrompt: ready };
}
