// @module lib/tituloPagina — título da aba/Google sem passar de 65 caracteres
// (o Google corta títulos longos). Tenta cada sufixo em ordem; se nenhum couber,
// usa só o título. MESMA regra de backend/services/seo_html.titulo_pagina — o HTML
// inicial do servidor e o Helmet do React precisam sair iguais (o teste confere).
export const LIMITE_TITULO = 65;

export function tituloPagina(titulo, sufixos) {
  const t = titulo || '';
  for (const s of sufixos) {
    if ((t + s).length <= LIMITE_TITULO) return t + s;
  }
  return t;
}

export const SUFIXOS_BLOG = [' | Blog AvalieImob', ' | AvalieImob'];
export const SUFIXOS_SERVICO = [' | AvalieImob - RomaTec', ' | AvalieImob'];
