// Embedded Signup descontinuado. A integração oficial por ID/token permanece
// no painel de Integrações e nas rotas existentes de mensagens e webhook.
export const isWhatsAppId = v => /^\d{6,30}$/.test(String(v || ''));
export const validatePin = v => /^\d{6}$/.test(String(v || ''));

export async function handleMetaWhatsAppSignup(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    code: 'embedded_signup_disabled',
    error: 'Conexão automática desativada. Utilize WhatsApp Oficial (Cloud API) em Integrações, com ID do número e token permanente.'
  });
}
