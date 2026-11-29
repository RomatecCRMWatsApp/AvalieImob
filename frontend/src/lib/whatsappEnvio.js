// @module lib/whatsappEnvio — rótulo de por onde o WhatsApp saiu (resposta do backend).
export function viaWhatsapp(res) {
  const p = String((res && (res.provider || (res.response && res.response.provider))) || '').toLowerCase();
  if (p === 'romatec_oficial') return 'via número oficial da Romatec';
  if (p === 'meta') return 'via Meta';
  if (p === 'zapi') return 'via Z-API';
  return 'pelo WhatsApp';
}

// Descrição do toast: aviso de "pendente" (arquivo chega quando o cliente responder) + extra.
export function descricaoEnvio(res, extra) {
  const partes = [res && res.aviso, extra].filter(Boolean);
  return partes.length ? partes.join(' · ') : undefined;
}
