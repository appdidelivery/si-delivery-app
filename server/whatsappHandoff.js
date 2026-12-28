// Política de transbordo por estabelecimento. Não transmite texto à IA nem envia mensagens.
export function handoffUnknownEnabled(storeId, settings = {}) {
    return (settings.handoffOnUnknown ?? (storeId === 'acailuisa')) === true;
}

export function isDeliveryTimingQuestion(text = '') {
    const normalized = String(text).toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[!?.,;:]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return /\b(entrega|entregar|entregam|receber|chega|chegar|levar)\b/.test(normalized)
        && (/\b(ate|hoje|amanha|quando|horas|horario|possivel|consegue|praia)\b/.test(normalized)
            || /\b\d{1,2}(?:[:h]\d{0,2})?\b/.test(normalized));
}
