// @module dispositivo — identificador ESTIMADO do aparelho (FingerprintJS, MIT).
// Usado só como evidência e alerta (segurança da conta, teste grátis repetido,
// prova de autoria das assinaturas). Nunca bloqueia nada sozinho.
// O servidor guarda apenas um hash (HMAC) do valor — ver backend/services/dispositivo.py.
let _promessa = null;
let _valor = null;

export function obterDispositivo() {
  if (_valor) return Promise.resolve(_valor);
  if (!_promessa) {
    _promessa = import('@fingerprintjs/fingerprintjs')
      .then((m) => (m.default || m).load({ monitoring: false }))
      .then((fp) => fp.get())
      .then((r) => { _valor = r?.visitorId || null; return _valor; })
      .catch(() => null);
  }
  return _promessa;
}

// Valor já calculado (síncrono). null enquanto não terminou.
export function dispositivoAtual() { return _valor; }
