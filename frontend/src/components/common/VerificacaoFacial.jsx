// @module VerificacaoFacial — confirmação OPCIONAL de identidade na assinatura:
// selfie + foto do documento (CNH/RG). Rosto é dado sensível (LGPD art. 11): só
// é enviado com o consentimento específico marcado. O servidor compara e guarda
// apenas o resultado (estimado) — nunca bloqueia a assinatura.
import React, { useState } from 'react';

const VERDE = '#0C3320';

function comprimir(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const esc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * esc);
        c.height = Math.round(img.height * esc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/**
 * props: valor {consentimento_biometrico, selfie_base64, documento_base64, documento_tipo}
 *        onChange(novoValor), escuro (tema escuro das páginas de contrato/doc-ext)
 */
export default function VerificacaoFacial({ valor = {}, onChange, escuro = false }) {
  const [aberto, setAberto] = useState(!!valor.consentimento_biometrico);
  const [erro, setErro] = useState('');
  const cor = escuro ? '#E5E7EB' : '#1F2937';
  const sub = escuro ? '#9CA3AF' : '#6B7280';
  const borda = escuro ? 'rgba(255,255,255,0.18)' : '#E5E7EB';

  const set = (k, v) => onChange({ ...valor, [k]: v });
  const foto = async (k, e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErro('');
    try { set(k, await comprimir(f)); } catch (err) { setErro(err.message); }
  };

  const Btn = ({ k, label, capture }) => (
    <label style={{ flex: 1, minWidth: 140, minHeight: 88, border: `1px dashed ${borda}`, borderRadius: 10,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 6, cursor: 'pointer', padding: 8, color: cor, fontSize: 13, textAlign: 'center' }}>
      {valor[k]
        ? <img src={valor[k]} alt={label} style={{ maxHeight: 90, maxWidth: '100%', borderRadius: 6 }} />
        : <span style={{ fontSize: 26 }} aria-hidden>📷</span>}
      <span>{valor[k] ? `Trocar — ${label}` : label}</span>
      <input type="file" accept="image/*" capture={capture} style={{ display: 'none' }}
        onChange={(e) => foto(k, e)} />
    </label>
  );

  return (
    <div style={{ border: `1px solid ${borda}`, borderRadius: 12, padding: 12, margin: '12px 0', color: cor }}>
      <button type="button" onClick={() => setAberto((a) => !a)}
        style={{ background: 'none', border: 0, padding: 0, color: cor, fontWeight: 600, fontSize: 14,
          cursor: 'pointer', minHeight: 44, textAlign: 'left', width: '100%' }}>
        {aberto ? '▾' : '▸'} Confirmar minha identidade com selfie (opcional)
      </button>
      {aberto && (
        <div>
          <p style={{ fontSize: 12, color: sub, margin: '4px 0 10px' }}>
            Reforça a prova de que foi você quem assinou. Não é obrigatório: a assinatura vale sem isso.
          </p>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, marginBottom: 10 }}>
            <input type="checkbox" checked={!!valor.consentimento_biometrico}
              onChange={(e) => set('consentimento_biometrico', e.target.checked)}
              style={{ width: 22, height: 22, flexShrink: 0, accentColor: VERDE }} />
            <span>
              Autorizo o uso da minha selfie e da foto do meu documento para comparar os rostos e
              confirmar a minha identidade nesta assinatura (dado sensível — LGPD, art. 11, I). As fotos
              não são guardadas; fica registrado só o resultado da comparação. Posso não autorizar.
            </span>
          </label>
          {valor.consentimento_biometrico && (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Btn k="selfie_base64" label="Tirar selfie" capture="user" />
                <Btn k="documento_base64" label="Foto do documento (CNH ou RG)" capture="environment" />
              </div>
              <select value={valor.documento_tipo || 'cnh'} onChange={(e) => set('documento_tipo', e.target.value)}
                style={{ marginTop: 8, height: 44, borderRadius: 8, padding: '0 8px', width: '100%' }}>
                <option value="cnh">CNH</option>
                <option value="rg">RG</option>
                <option value="outro">Outro documento com foto</option>
              </select>
              <p style={{ fontSize: 12, color: sub, marginTop: 6 }}>
                Selfie: rosto de frente, bem iluminado, sem óculos escuros. Documento: a foto do rosto nítida.
              </p>
            </>
          )}
          {erro && <p style={{ color: '#DC2626', fontSize: 13 }}>{erro}</p>}
        </div>
      )}
    </div>
  );
}

// Só envia ao servidor quando há consentimento E as duas fotos.
export function payloadFacial(v = {}) {
  if (!v.consentimento_biometrico || !v.selfie_base64 || !v.documento_base64) return {};
  return {
    consentimento_biometrico: true,
    selfie_base64: v.selfie_base64,
    documento_base64: v.documento_base64,
    documento_tipo: v.documento_tipo || 'cnh',
  };
}
