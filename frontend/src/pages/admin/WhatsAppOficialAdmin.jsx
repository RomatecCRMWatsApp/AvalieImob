// @module WhatsAppOficialAdmin — histórico do WhatsApp oficial da Romatec (ponte do CRM).
// Só leitura: o que o AvalieImob enviou pelo número oficial + respostas. Responder é no CRM.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageCircle, ArrowLeft, ExternalLink, Search, RefreshCw } from 'lucide-react';
import { adminAPI } from '../../lib/api';
import { BrandSpinner } from '../../components/brand/BrandSpinner';
import { fmtDataHora, fmtDataHoraCurta } from '../../utils/datasServidor';

const CRM_CAIXA = 'https://romateccrm.com/caixa-entrada';
const STATUS = {
  enviada: { t: 'enviada', c: 'text-gray-500' },
  sent: { t: 'enviada', c: 'text-gray-500' },
  entregue: { t: 'entregue', c: 'text-sky-600' },
  delivered: { t: 'entregue', c: 'text-sky-600' },
  lida: { t: 'lida', c: 'text-emerald-600' },
  read: { t: 'lida', c: 'text-emerald-600' },
  falhou: { t: 'não chegou', c: 'text-red-600' },
  failed: { t: 'não chegou', c: 'text-red-600' },
  pendente: { t: 'aguardando resposta do cliente', c: 'text-amber-600' },
};

const fmtFone = (t) => {
  const d = String(t || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t || '—';
};

function Balao({ m }) {
  const out = m.direcao === 'out';
  const st = STATUS[String(m.status || '').toLowerCase()];
  return (
    <div className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm ${out ? 'bg-[#DCF2E4] text-gray-900 rounded-br-sm' : 'bg-white border border-gray-200 text-gray-900 rounded-bl-sm'}`}>
        {m.referencia && (
          <div className="text-[11px] font-semibold text-[#0C3320] mb-0.5">{m.referencia}</div>
        )}
        <div className="whitespace-pre-wrap break-words">{m.texto || <span className="italic text-gray-500">(sem texto)</span>}</div>
        <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-gray-500">
          {out && st && <span className={st.c}>{st.t}</span>}
          {out && !st && m.status && <span>{m.status}</span>}
          <span>{fmtDataHoraCurta(m.em)}</span>
        </div>
        {m.erro && <div className="mt-1 text-[11px] text-red-600">Motivo: {m.erro}</div>}
      </div>
    </div>
  );
}

export default function WhatsAppOficialAdmin() {
  const [dias, setDias] = useState(30);
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [sel, setSel] = useState(null);

  const carregar = useCallback(() => {
    adminAPI.whatsappOficial(dias)
      .then((r) => { setD(r); setErro(''); })
      .catch((e) => setErro(e?.response?.data?.detail || 'Não foi possível carregar o histórico.'));
  }, [dias]);

  useEffect(() => { setD(null); carregar(); }, [carregar]);
  useEffect(() => {
    const t = setInterval(carregar, 10000);
    return () => clearInterval(t);
  }, [carregar]);

  const conversas = useMemo(() => {
    const por = {};
    (d?.mensagens || []).forEach((m) => {
      const k = String(m.telefone || '').replace(/\D/g, '');
      if (!por[k]) por[k] = { telefone: k, nome: '', msgs: [] };
      if (m.nome && !por[k].nome) por[k].nome = m.nome;
      por[k].msgs.push(m);
    });
    return Object.values(por).map((c) => {
      c.msgs.sort((a, b) => String(a.em).localeCompare(String(b.em)));
      c.ultima = c.msgs[c.msgs.length - 1];
      return c;
    }).sort((a, b) => String(b.ultima?.em).localeCompare(String(a.ultima?.em)));
  }, [d]);

  const filtradas = conversas.filter((c) => {
    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return c.telefone.includes(q.replace(/\D/g, '') || '~') || (c.nome || '').toLowerCase().includes(q);
  });
  const atual = conversas.find((c) => c.telefone === sel);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-tight text-[#C9A84C] flex items-center gap-2">
            <MessageCircle className="w-7 h-7" /> WhatsApp oficial
          </h1>
          <p className="text-sm text-gray-500 mt-1">Mensagens que o AvalieImob enviou pelo número oficial da Romatec e as respostas. Atualiza a cada 10 s.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))} className="h-10 rounded-lg border border-gray-300 px-2 text-sm bg-white">
            {[7, 30, 90].map((n) => <option key={n} value={n}>Últimos {n} dias</option>)}
          </select>
          <button type="button" onClick={carregar} className="h-10 px-3 rounded-lg border border-gray-300 bg-white text-sm flex items-center gap-1">
            <RefreshCw className="w-4 h-4" /> Atualizar
          </button>
          <a href={CRM_CAIXA} target="_blank" rel="noreferrer" className="h-10 px-3 rounded-lg bg-[#0C3320] text-white text-sm flex items-center gap-1">
            Responder no CRM <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      {erro && <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm p-3">{erro}</div>}
      {d && d.ativa === false && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-sm p-3">{d.aviso}</div>
      )}
      {!d && !erro && <div className="py-10 flex justify-center"><BrandSpinner label="Carregando histórico…" /></div>}

      {d && d.ativa !== false && (
        <div className="grid md:grid-cols-[320px_1fr] gap-3 min-h-[60vh]">
          <div className={`${sel ? 'hidden md:block' : ''} rounded-xl border border-gray-200 bg-white overflow-hidden min-w-0`}>
            <div className="p-2 border-b border-gray-100 relative">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou telefone"
                className="w-full h-10 pl-8 pr-2 rounded-lg border border-gray-200 text-sm" />
            </div>
            {filtradas.length === 0 && <div className="p-4 text-sm text-gray-500">Nenhuma mensagem no período.</div>}
            <ul className="divide-y divide-gray-100 max-h-[65vh] overflow-y-auto">
              {filtradas.map((c) => (
                <li key={c.telefone}>
                  <button type="button" onClick={() => setSel(c.telefone)}
                    className={`w-full text-left px-3 py-2.5 min-h-[56px] hover:bg-gray-50 ${sel === c.telefone ? 'bg-[#F4F1E6]' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-gray-900 truncate">{c.nome || fmtFone(c.telefone)}</span>
                      <span className="text-[11px] text-gray-500 shrink-0">{fmtDataHoraCurta(c.ultima?.em)}</span>
                    </div>
                    {c.nome && <div className="text-xs text-gray-500">{fmtFone(c.telefone)}</div>}
                    <div className="text-xs text-gray-600 truncate">
                      {c.ultima?.direcao === 'in' ? '↩ ' : ''}{c.ultima?.texto || c.ultima?.referencia || ''}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${sel ? '' : 'hidden md:flex'} rounded-xl border border-gray-200 bg-[#F7F5EF] flex flex-col min-w-0`}>
            {!atual && <div className="m-auto p-6 text-sm text-gray-500">Escolha uma conversa.</div>}
            {atual && (
              <>
                <div className="flex items-center gap-2 p-3 border-b border-gray-200 bg-white rounded-t-xl">
                  <button type="button" onClick={() => setSel(null)} className="md:hidden w-11 h-11 -ml-2 flex items-center justify-center" aria-label="Voltar para a lista">
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{atual.nome || fmtFone(atual.telefone)}</div>
                    <div className="text-xs text-gray-500">{fmtFone(atual.telefone)} · última {fmtDataHora(atual.ultima?.em)}</div>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[65vh]">
                  {atual.msgs.map((m, i) => <Balao key={m.id || i} m={m} />)}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
