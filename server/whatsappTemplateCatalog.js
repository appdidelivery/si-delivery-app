// Read-only Meta catalog. All requests use the store's own saved token.
const graphRoot = 'https://graph.facebook.com/v25.0/';
const validId = value => /^\d{6,30}$/.test(String(value || ''));
const placeholders = text => [...String(text || '').matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map(m => m[1]);
export function normalizeMetaTemplate(t) {
  const components = Array.isArray(t.components) ? t.components : [];
  const body = components.find(c => c.type === 'BODY');
  const vars = placeholders(body?.text);
  const distinct = [...new Set(vars)];
  const bodyVariableCount = distinct.length;
  const positional = bodyVariableCount <= 20 && distinct.every(v => /^[1-9]\d*$/.test(v)) && Array.from({length:bodyVariableCount},(_,i)=>String(i+1)).every(v=>distinct.includes(v));
  const unsupported = !body || !positional || components.some(c => {
    if (c.type === 'BODY') return false;
    if (c.type === 'FOOTER') return placeholders(c.text).length > 0;
    if (c.type === 'HEADER') return c.format !== 'TEXT' || placeholders(c.text).length > 0;
    if (c.type === 'BUTTONS') return !Array.isArray(c.buttons) || c.buttons.some(b =>
      !['QUICK_REPLY','URL','PHONE_NUMBER'].includes(b.type) || placeholders(b.url).length > 0 || placeholders(b.text).length > 0);
    return true;
  });
  return {
    id: String(t.id || ''), name: String(t.name || ''), status: String(t.status || ''),
    language: String(t.language || ''), category: String(t.category || ''),
    bodyText: String(body?.text || ''), bodyVariableCount, unsupported,
    staticSend: !unsupported && bodyVariableCount === 0
  };
}

export function catalogError(message, statusCode = 422) {
  return Object.assign(new Error(message), { statusCode });
}

async function readEdge(wabaId, edge, fields, token, fetcher = fetch) {
  if (!validId(wabaId)) throw catalogError('WABA ID inválido.', 400);
  let after = '', rows = [];
  const seen = new Set();
  for (let page=0; page<20; page++) {
    const url = new URL(graphRoot + wabaId + '/' + edge);
    url.searchParams.set('fields', fields);
    url.searchParams.set('limit', '100');
    if (after) url.searchParams.set('after', after);
    let response, obj;
    try {
      response = await fetcher(url.toString(), { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000) });
      obj = await response.json();
    } catch {
      throw catalogError('Não foi possível consultar a Meta. Tente novamente.', 503);
    }
    if (!response.ok || !Array.isArray(obj.data)) throw catalogError('A Meta não autorizou a consulta. Verifique o acesso à WABA e whatsapp_business_management.');
    rows.push(...obj.data);
    if (!obj.paging?.next) return rows;
    const cursor = obj.paging?.cursors?.after;
    if (!cursor || seen.has(cursor)) throw catalogError('Paginação da Meta incompleta. Tente novamente.');
    seen.add(cursor);
    after = cursor;
  }
  throw catalogError('A consulta excedeu o limite de páginas. Nenhum catálogo parcial foi retornado.');
}

export async function verifyWabaPhone(wabaId, wa, fetcher = fetch) {
  if (!validId(wa?.phoneNumberId) || !wa?.apiToken) throw catalogError('Salve as credenciais oficiais do WhatsApp primeiro.', 409);
  const phones = await readEdge(wabaId, 'phone_numbers', 'id', wa.apiToken, fetcher);
  if (!phones.some(p => String(p.id) === String(wa.phoneNumberId))) {
    throw catalogError('Essa WABA não contém o número ativo da loja. Nenhuma alteração foi feita.');
  }
}

export async function readStoreTemplates(wa, fetcher = fetch) {
  const wabaId = String(wa?.wabaId || wa?.whatsappBusinessAccountId || '');
  if (!wabaId) return { wabaId: '', needsWaba: true, templates: [] };
  await verifyWabaPhone(wabaId, wa, fetcher);
  const rows = await readEdge(wabaId, 'message_templates', 'id,name,status,language,category,components', wa.apiToken, fetcher);
  return { wabaId, needsWaba: false, templates: rows.map(normalizeMetaTemplate).filter(t => t.name && t.id) };
}
