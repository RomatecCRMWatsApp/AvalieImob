// @module EnvioWhatsAppModal — janela de envio pelo WhatsApp com confirmação.
// Pede o número, valida, envia e mostra na própria janela se deu certo ou o erro.
import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, CheckCircle2, AlertTriangle, X, Loader2 } from 'lucide-react';
import { viaWhatsapp } from '../../lib/whatsappEnvio';

const soDigitos = (v) => String(v || '').replace(/\D/g, '');

export function validarTelefone(num) {
  const d = soDigitos(num);
  if (!d) return 'Informe o número de WhatsApp.';
  if (!d.startsWith('55')) return 'Comece pelo 55 (código do Brasil). Ex.: 5599991811246';
  if (d.length < 12 || d.length > 13) return 'Número incompleto: use 55 + DDD + número. Ex.: 5599991811246';
  return '';
}

function msgErro(e) {
  const d = e?.response?.data?.detail;
  if (Array.isArray(d)) return d[0]?.msg || 'Erro ao enviar.';
  if (typeof d === 'string' && d) return d;
  if (e?.message === 'Network Error') return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  return 'Não foi possível enviar. Tente de novo.';
}

/**
 * props: open, titulo, descricao, telefoneInicial, onEnviar(numero) => Promise<res>,
 *        onClose, onFallbackManual(numero) (opcional: abre wa.me quando não há integração)
 */
export default function EnvioWhatsAppModal({
  open, titulo = 'Enviar pelo WhatsApp', descricao, telefoneInicial = '55',
  onEnviar, onClose, onFallbackManual,
}) {
  const [tel, setTel] = useState(telefoneInicial);
  const [fase, setFase] = useState('form'); // form | enviando | ok | erro
  const [erroCampo, setErroCampo] = useState('');
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTel(telefoneInicial || '55'); setFase('form'); setErroCampo('');
      setResultado(null); setErro('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open, telefoneInicial]);

  if (!open) return null;

  const enviar = async () => {
    const v = validarTelefone(tel);
    if (v) { setErroCampo(v); return; }
    setErroCampo(''); setFase('enviando');
    try {
      const res = await onEnviar(soDigitos(tel));
      setResultado(res || {}); setFase('ok');
    } catch (e) {
      setErro(msgErro(e)); setFase('erro');
    }
  };

  const semIntegracao = /não configurad|Cadastre|configurad/i.test(erro);

  return (
    <div className="fixed inset-0 z-[1300] bg-black/50 flex items-center justify-center p-4"
      role="dialog" aria-modal="true" onClick={fase === 'enviando' ? undefined : onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2 font-semibold text-gray-900">
            <MessageCircle className="w-5 h-5 text-[#25D366]" /> {titulo}
          </div>
          {fase !== 'enviando' && (
            <button type="button" onClick={onClose} aria-label="Fechar"
              className="w-10 h-10 -mr-2 flex items-center justify-center text-gray-500 hover:text-gray-800">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="px-5 py-5">
          {(fase === 'form' || fase === 'enviando') && (
            <>
              {descricao && <p className="text-sm text-gray-600 mb-3">{descricao}</p>}
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="wa-tel">
                WhatsApp do destinatário
              </label>
              <input id="wa-tel" ref={inputRef} inputMode="numeric" autoComplete="tel"
                value={tel} disabled={fase === 'enviando'}
                onChange={(e) => { setTel(e.target.value); setErroCampo(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') enviar(); }}
                placeholder="5599991811246"
                className={`w-full h-11 rounded-lg border px-3 text-base ${erroCampo ? 'border-red-500' : 'border-gray-300'}`} />
              <p className="text-xs text-gray-500 mt-1">55 + DDD + número, só dígitos.</p>
              {erroCampo && (
                <p className="mt-2 text-sm text-red-700 flex items-start gap-1">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {erroCampo}
                </p>
              )}
            </>
          )}

          {fase === 'ok' && (
            <div className="text-center py-2">
              <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
              <div className="mt-3 text-lg font-semibold text-gray-900">Enviado {viaWhatsapp(resultado)}</div>
              <div className="mt-1 text-sm text-gray-600">Para {soDigitos(tel)}</div>
              {resultado?.aviso && (
                <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm p-3 text-left">
                  {resultado.aviso}
                </div>
              )}
            </div>
          )}

          {fase === 'erro' && (
            <div className="text-center py-2">
              <AlertTriangle className="w-14 h-14 text-red-600 mx-auto" />
              <div className="mt-3 text-lg font-semibold text-gray-900">Não foi enviado</div>
              <div className="mt-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm p-3 text-left break-words">
                {erro}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 px-5 pb-5">
          {(fase === 'form' || fase === 'enviando') && (
            <>
              <button type="button" onClick={onClose} disabled={fase === 'enviando'}
                className="h-11 px-4 rounded-lg border border-gray-300 text-sm disabled:opacity-50">Cancelar</button>
              <button type="button" onClick={enviar} disabled={fase === 'enviando'}
                className="h-11 px-5 rounded-lg bg-[#25D366] text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-70">
                {fase === 'enviando' ? <><Loader2 className="w-4 h-4 animate-spin" /> Enviando…</> : 'Enviar'}
              </button>
            </>
          )}
          {fase === 'ok' && (
            <button type="button" onClick={onClose}
              className="h-11 px-5 rounded-lg bg-[#0C3320] text-white text-sm font-semibold">OK</button>
          )}
          {fase === 'erro' && (
            <>
              {semIntegracao && onFallbackManual && (
                <button type="button" onClick={() => { onFallbackManual(soDigitos(tel)); onClose(); }}
                  className="h-11 px-4 rounded-lg border border-gray-300 text-sm">Abrir no WhatsApp Web</button>
              )}
              <button type="button" onClick={onClose}
                className="h-11 px-4 rounded-lg border border-gray-300 text-sm">Fechar</button>
              <button type="button" onClick={() => setFase('form')}
                className="h-11 px-5 rounded-lg bg-[#25D366] text-white text-sm font-semibold">Tentar de novo</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
