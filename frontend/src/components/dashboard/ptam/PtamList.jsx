import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandSpinner } from '../../brand/BrandSpinner';
import { Plus, FileText, Download, Trash2, Loader2, Calendar, FileDown, Mail, X, Send, Lock, Link2, Eye, Check, Copy, ExternalLink, Copy as CopyIcon, Receipt, MessageCircle, Edit3, ShieldCheck, RefreshCw, MapPin, Ruler, User } from 'lucide-react';
import { Button } from '../../ui/button';
import { useToast } from '../../../hooks/use-toast';
import { ptamAPI, ptamExtrasAPI, assinaturaAPI } from '../../../lib/api';
import AssinaturaDigital from './AssinaturaDigital';
import EnviarAssinaturaModal from '../assinatura/EnviarAssinaturaModal';
import AssinaturaPosicionadaModal from '../assinatura/AssinaturaPosicionadaModal';
import { fromM2, fmtBR } from '../../../utils/areaConversao';
import { isRuralImovel } from './shared/amostraCategoria';
import { resolvePtamStatus, calcularProgressoPtam } from './ptamStatus';
import PTAMStatusCircle from './PTAMStatusCircle';
import PTAMStatusBadge from './PTAMStatusBadge';
import { fmtDataHora } from '../../../utils/datasServidor';
import LinhaDoTempoEvidencias from '../../common/LinhaDoTempoEvidencias';
import { viaWhatsapp, descricaoEnvio } from '../../../lib/whatsappEnvio';
import EnvioWhatsAppModal from '../../common/EnvioWhatsAppModal';

// Resolve a URL da primeira foto do imóvel (itens podem ser string-id, url ou dict).
function primeiraFotoUrl(p) {
  const arr = Array.isArray(p.fotos_imovel) ? p.fotos_imovel : [];
  const item = arr[0];
  if (!item) return null;
  let u = typeof item === 'string' ? item : (item.url || item.image_id || item.id || '');
  if (!u) return null;
  u = String(u);
  return u.startsWith('http') || u.startsWith('/') ? u : `/api/upload/image/${u}`;
}

// Valor total do imóvel (mesma prioridade do badge de status).
function valorPtam(p) {
  return Number(
    p.resultado_valor_total || p.total_indemnity || p.ponderancia_valor_final ||
    p.valor_total_metodo || 0,
  );
}

// Elemento à direita do valor: gauge (rural concluído) ou círculo de status.
function CirculoLateral({ p, status }) {
  if (status === 'assinado') {
    return <PTAMStatusCircle status="assinado" dataAtualizacao={p.icp_signed_at || p.d4sign_assinado_em || p.updated_at} />;
  }
  if (status === 'concluido') {
    return <PTAMStatusCircle status="concluido" dataAtualizacao={p.updated_at} />;
  }
  const prog = calcularProgressoPtam(p);
  if (prog > 0) return <PTAMStatusCircle status="rascunho" progressoPercent={prog} />;
  return null;
}

// Resumo de campos do imóvel para o card da lista.
function resumoImovel(p) {
  const areaM2 = Number(p.imovel_area_a_considerar || p.imovel_area_construida || p.imovel_area_terreno || 0);
  const rural = isRuralImovel(p.property_type);
  const areaTxt = areaM2 > 0
    ? (rural ? `${fmtBR(fromM2(areaM2, 'ha'), 4)} ha` : `${fmtBR(areaM2, 2)} m²`)
    : null;
  const proprietario = (Array.isArray(p.proprietarios) && p.proprietarios[0]?.nome)
    || p.solicitante_nome || p.solicitante || null;
  const endereco = p.property_address || null;
  const matricula = p.property_matricula || null;
  return { areaTxt, proprietario, endereco, matricula };
}

// ── Modal de envio por email ──────────────────────────────────────────────────
const EmailModal = ({ ptam, onClose, onSent }) => {
  const { toast } = useToast();
  const [form, setForm] = useState({ destinatario: '', nome_cliente: '', mensagem_extra: '' });
  const [sending, setSending] = useState(false);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!form.destinatario.trim()) return;
    setSending(true);
    try {
      await ptamAPI.sendEmail(ptam.id, {
        destinatario: form.destinatario.trim(),
        nome_cliente: form.nome_cliente.trim(),
        mensagem_extra: form.mensagem_extra.trim(),
      });
      toast({ title: 'E-mail enviado com sucesso!' });
      onSent();
      onClose();
    } catch (err) {
      const detail = err?.response?.data?.detail || 'Erro ao enviar e-mail.';
      toast({ title: detail, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-emerald-900/10 flex items-center justify-center">
            <Mail className="w-5 h-5 text-emerald-900" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900 text-base">Enviar PTAM por E-mail</h2>
            <p className="text-xs text-gray-500">PTAM {ptam.number} — PDF em anexo</p>
          </div>
        </div>

        <form onSubmit={handleSend} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              E-mail do destinatário <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              required
              placeholder="cliente@exemplo.com"
              value={form.destinatario}
              onChange={e => setForm(f => ({ ...f, destinatario: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm
                         focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nome do cliente
            </label>
            <input
              type="text"
              placeholder="Ex.: João da Silva"
              value={form.nome_cliente}
              onChange={e => setForm(f => ({ ...f, nome_cliente: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm
                         focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Mensagem adicional (opcional)
            </label>
            <textarea
              rows={3}
              placeholder="Ex.: Qualquer dúvida estou à disposição."
              value={form.mensagem_extra}
              onChange={e => setForm(f => ({ ...f, mensagem_extra: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none
                         focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={sending || !form.destinatario.trim()}
              className="flex-1 bg-emerald-900 hover:bg-emerald-800 text-white"
            >
              {sending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Enviando...</>
              ) : (
                <><Send className="w-4 h-4 mr-2" />Enviar</>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ── Lista de PTAMs ─────────────────────────────────────────────────────────────
const PtamList = () => {
  const nav = useNavigate();
  const { toast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pdfLoading, setPdfLoading] = useState({});
  const [modalPdf, setModalPdf] = useState(null);
  const [docxLoading, setDocxLoading] = useState({});
  const [emailModal, setEmailModal] = useState(null);
  const [shareModal, setShareModal] = useState(null);
  const [shareLoading, setShareLoading] = useState({});
  const [assinaturaModal, setAssinaturaModal] = useState(null);
  const [posicionarModal, setPosicionarModal] = useState(null);
  const [reciboModal, setReciboModal] = useState(null);
  const [telegramModal, setTelegramModal] = useState(null);
  const [eventosModal, setEventosModal] = useState(null);
  const [linhaTempo, setLinhaTempo] = useState(null);
  const [envioExternoModal, setEnvioExternoModal] = useState(null);
  const [cloneLoading, setCloneLoading] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await ptamAPI.list()); }
    catch (err) { console.warn(err); toast({ title: 'Erro ao carregar', variant: 'destructive' }); }
    finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const handleCompartilhar = async (ptam) => {
    setShareLoading(prev => ({ ...prev, [ptam.id]: true }));
    try {
      if (ptam.link_publico_ativo) {
        // Já tem link ativo, apenas copiar
        const url = `${window.location.origin}/laudo/${ptam.link_publico_token}`;
        navigator.clipboard.writeText(url);
        toast({ title: 'Link copiado!', description: 'URL copiada para a área de transferência' });
      } else {
        // Gerar novo link
        const res = await ptamAPI.compartilhar(ptam.id);
        navigator.clipboard.writeText(res.url);
        toast({ title: 'Link gerado!', description: 'URL copiada para a área de transferência' });
        load(); // Recarregar lista
      }
    } catch (err) {
      toast({ title: 'Erro ao compartilhar', description: err.response?.data?.detail, variant: 'destructive' });
    } finally {
      setShareLoading(prev => ({ ...prev, [ptam.id]: false }));
    }
  };

  const handleDesativarCompartilhamento = async (ptam) => {
    try {
      await ptamAPI.desativarCompartilhamento(ptam.id);
      toast({ title: 'Compartilhamento desativado' });
      load();
    } catch (err) {
      toast({ title: 'Erro ao desativar', variant: 'destructive' });
    }
  };

  const remove = async (id) => {
    if (!window.confirm('Remover este PTAM? Esta ação não pode ser desfeita.')) return;
    try { await ptamAPI.remove(id); setItems(items.filter((p) => p.id !== id)); toast({ title: 'PTAM removido' }); }
    catch { toast({ title: 'Erro ao remover', variant: 'destructive' }); }
  };

  const clonar = async (p) => {
    setCloneLoading(prev => ({ ...prev, [p.id]: true }));
    try {
      const novo = await ptamExtrasAPI.clonar(p.id);
      toast({ title: `PTAM clonado: ${novo.numero_ptam || novo.number}` });
      load();
    } catch (e) {
      toast({ title: 'Erro ao clonar', description: e.response?.data?.detail, variant: 'destructive' });
    } finally {
      setCloneLoading(prev => ({ ...prev, [p.id]: false }));
    }
  };

  // Envio direto via Z-API ou Meta (provedor configurado em Configurações).
  // Faz fallback pra wa.me se a integração não estiver configurada.
  const [waEnvio, setWaEnvio] = useState(null); // PTAM em envio (janela de confirmação)
  const enviarWhatsApp = (p) => setWaEnvio(p);
  const fallbackManualLaudo = (p, phone) => {
    const link = `${window.location.origin}/laudo/${p.link_publico_token || ''}`;
    const texto = `Segue o laudo PTAM ${p.numero_ptam || p.number}` + (p.link_publico_ativo ? `\n${link}` : '');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(texto)}`, '_blank');
  };

  // Extrai a mensagem de erro real do backend. Como o responseType é 'blob',
  // o corpo do erro (JSON {detail}) chega como Blob e precisa ser lido como texto.
  const extrairErroBlob = async (e) => {
    try {
      const data = e?.response?.data;
      if (data instanceof Blob) {
        const txt = await data.text();
        try { return JSON.parse(txt)?.detail || txt; } catch { return txt; }
      }
      return e?.response?.data?.detail || e?.message || 'Tente novamente';
    } catch { return e?.message || 'Tente novamente'; }
  };

  const download = async (p) => {
    setDocxLoading((prev) => ({ ...prev, [p.id]: true }));
    try {
      const blob = await ptamAPI.downloadDocx(p.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PTAM_${(p.number || 'sem-numero').replace(/\//g, '-')}.docx`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast({ title: 'DOCX gerado com sucesso' });
    } catch (e) {
      const detalhe = await extrairErroBlob(e);
      toast({ title: 'Erro ao baixar DOCX', description: detalhe, variant: 'destructive' });
    }
    finally { setDocxLoading((prev) => ({ ...prev, [p.id]: false })); }
  };

  const downloadPdf = async (p) => {
    setPdfLoading((prev) => ({ ...prev, [p.id]: true }));
    try {
      const blob = await ptamAPI.downloadPdf(p.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      a.download = `PTAM_${(p.number || 'sem-numero').replace(/\//g, '-')}_${date}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast({ title: 'PDF gerado com sucesso' });
    } catch (e) {
      const detalhe = await extrairErroBlob(e);
      toast({ title: 'Erro ao gerar PDF', description: detalhe, variant: 'destructive' });
    } finally {
      setPdfLoading((prev) => ({ ...prev, [p.id]: false }));
    }
  };

  const baixarAssinado = async (p) => {
    setPdfLoading((prev) => ({ ...prev, [p.id]: true }));
    try {
      const blob = await assinaturaAPI.downloadIcp('ptam', p.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PTAM_${(p.number || 'sem-numero').replace(/\//g, '-')}_ASSINADO_ICP.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast({ title: 'PDF assinado baixado' });
    } catch (e) {
      const detalhe = await extrairErroBlob(e);
      toast({ title: 'Erro ao baixar PDF assinado', description: detalhe, variant: 'destructive' });
    } finally {
      setPdfLoading((prev) => ({ ...prev, [p.id]: false }));
    }
  };

  const zerarAssinatura = async (p) => {
    if (!window.confirm(`Zerar a assinatura do PTAM ${p.numero_ptam || p.number}?\n\nO PDF assinado será removido e o laudo volta a "não assinado" para re-assinar.`)) return;
    try {
      await assinaturaAPI.resetarIcp('ptam', p.id);
      setItems((prev) => prev.map((x) => x.id === p.id
        ? { ...x, icp_status: undefined, icp_signed_at: undefined, icp_hash: undefined, icp_pdf_url: undefined }
        : x));
      toast({ title: 'Assinatura zerada', description: 'Pode re-assinar agora.' });
    } catch (e) {
      const detalhe = await extrairErroBlob(e);
      toast({ title: 'Erro ao zerar assinatura', description: detalhe, variant: 'destructive' });
    }
  };

  const visualizarPdf = async (p) => {
    setPdfLoading((prev) => ({ ...prev, [p.id]: true }));
    try {
      const blob = await ptamAPI.downloadPdf(p.id);
      const url = window.URL.createObjectURL(blob);
      setModalPdf({ url, titulo: `PTAM ${p.number || ''} — ${p.property_label || p.titulo || ''}`.replace(/—\s*$/, '').trim() });
    } catch (e) {
      const detalhe = await extrairErroBlob(e);
      toast({ title: 'Erro ao abrir PDF', description: detalhe, variant: 'destructive' });
    } finally {
      setPdfLoading((prev) => ({ ...prev, [p.id]: false }));
    }
  };
  const fecharModalPdf = () => {
    setModalPdf((m) => { if (m?.url) window.URL.revokeObjectURL(m.url); return null; });
  };

  // Modal de compartilhamento
  const ShareModal = ({ ptam, onClose }) => {
    const url = `${window.location.origin}/laudo/${ptam.link_publico_token}`;
    const [copied, setCopied] = useState(false);
    const [telefone, setTelefone] = useState('55');
    const [enviando, setEnviando] = useState(false);
    const [retorno, setRetorno] = useState(null); // {ok, texto, extra}

    const copyLink = () => {
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };

    // Envia o laudo via Z-API/Meta (integração configurada). Só cai pro WhatsApp
    // Web manual se a integração não estiver configurada.
    const shareWhatsApp = async () => {
      const num = (telefone || '').replace(/\D/g, '');
      if (num.length < 12) {
        setRetorno({ ok: false, texto: 'Número incompleto: use 55 + DDD + número. Ex.: 5599991811246' });
        return;
      }
      setEnviando(true); setRetorno(null);
      try {
        const res = await ptamExtrasAPI.enviarWhatsAppLink(ptam.id, num);
        setRetorno({ ok: true, texto: `Link enviado ${viaWhatsapp(res)} para ${num}.`, extra: descricaoEnvio(res) });
      } catch (e) {
        const detail = e.response?.data?.detail || '';
        if (detail.includes('não configurada') || detail.includes('Cadastre') || detail.includes('configurad')) {
          const text = `Segue o laudo de avaliação do imóvel — PTAM ${ptam.number}:\n${url}`;
          window.open(`https://wa.me/${num}?text=${encodeURIComponent(text)}`, '_blank');
          toast({ title: 'Z-API/Meta não configurados', description: 'Abrindo no WhatsApp Web (modo manual).' });
        } else {
          setRetorno({ ok: false, texto: detail || 'Não foi possível enviar. Tente de novo.' });
        }
      } finally {
        setEnviando(false);
      }
    };

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative">
          <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-emerald-900/10 flex items-center justify-center">
              <Link2 className="w-5 h-5 text-emerald-900" />
            </div>
            <div>
              <h2 className="font-semibold text-gray-900 text-base">Link de Compartilhamento</h2>
              <p className="text-xs text-gray-500">PTAM {ptam.number}</p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-gray-50 rounded-lg p-3">
              <p className="text-xs text-gray-500 mb-1">URL do laudo</p>
              <div className="flex gap-2">
                <input 
                  type="text" 
                  value={url} 
                  readOnly 
                  className="flex-1 bg-white border rounded px-3 py-2 text-sm font-mono text-gray-600"
                />
                <Button variant="outline" size="sm" onClick={copyLink}>
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-sm text-gray-600">
              <Eye className="w-4 h-4" />
              <span>{ptam.visualizacoes || 0} visualizações</span>
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-1">Enviar direto para um número (opcional)</p>
              <input
                type="tel"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="55 99 99999-9999 (DDI + DDD)"
                className="w-full bg-white border rounded px-3 py-2 text-sm"
              />
              <p className="text-[11px] text-gray-400 mt-1">55 + DDD + número, só dígitos.</p>
            </div>

            {retorno && (
              <div role="alert" className={`rounded-lg border p-3 text-sm break-words ${retorno.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
                <div className="font-semibold">{retorno.ok ? '✓ Enviado' : '✕ Não foi enviado'}</div>
                <div>{retorno.texto}</div>
                {retorno.extra && <div className="mt-1">{retorno.extra}</div>}
              </div>
            )}

            <div className="flex gap-2">
              <Button className="flex-1 bg-green-600 hover:bg-green-700 text-white" onClick={shareWhatsApp} disabled={enviando}>
                {enviando ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                {enviando ? 'Enviando...' : 'WhatsApp'}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => window.open(url, '_blank')}>
                <ExternalLink className="w-4 h-4 mr-2" />
                Abrir
              </Button>
            </div>

            <Button 
              variant="outline" 
              className="w-full text-red-600 border-red-200 hover:bg-red-50"
              onClick={() => { handleDesativarCompartilhamento(ptam); onClose(); }}
            >
              Desativar link
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <EnvioWhatsAppModal
        open={!!waEnvio}
        titulo="Enviar laudo pelo WhatsApp"
        descricao={waEnvio ? `PTAM ${waEnvio.numero_ptam || waEnvio.number || ''}` : ''}
        onClose={() => setWaEnvio(null)}
        onEnviar={async (num) => { const r = await ptamExtrasAPI.enviarWhatsApp(waEnvio.id, num); load(); return r; }}
        onFallbackManual={(num) => fallbackManualLaudo(waEnvio, num)}
      />
      {emailModal && (
        <EmailModal
          ptam={emailModal}
          onClose={() => setEmailModal(null)}
          onSent={load}
        />
      )}

      {shareModal && (
        <ShareModal
          ptam={shareModal}
          onClose={() => setShareModal(null)}
        />
      )}

      {assinaturaModal && (
        <AssinaturaDigital
          tipo="ptam"
          docId={assinaturaModal.id}
          docData={assinaturaModal}
          onClose={() => setAssinaturaModal(null)}
          onUpdate={(updates) => {
            setItems(prev => prev.map(p => p.id === assinaturaModal.id ? { ...p, ...updates } : p));
          }}
        />
      )}

      {posicionarModal && (
        <AssinaturaPosicionadaModal
          tipo="ptam"
          documentId={posicionarModal.id}
          onAssinado={() => {
            setItems(prev => prev.map(p => p.id === posicionarModal.id
              ? { ...p, icp_status: 'assinado', icp_signed_at: new Date().toISOString() } : p));
            setPosicionarModal(null);
          }}
          onFechar={() => setPosicionarModal(null)}
        />
      )}

      {reciboModal && (
        <ReciboModal
          ptam={reciboModal}
          onClose={() => setReciboModal(null)}
          onGerado={load}
        />
      )}

      {telegramModal && (
        <TelegramModal
          ptam={telegramModal}
          onClose={() => setTelegramModal(null)}
        />
      )}

      {envioExternoModal && (
        <EnviarAssinaturaModal
          origemTipo="ptam"
          origemId={envioExternoModal.id}
          origemLabel={`PTAM ${envioExternoModal.number || ''}`.trim()}
          onClose={() => setEnvioExternoModal(null)}
        />
      )}

      {eventosModal && (
        <LinkEventosModal
          ptam={eventosModal}
          onClose={() => setEventosModal(null)}
        />
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#B8860B] dark:text-amber-400">PTAM — Pareceres Técnicos</h1>
          <p className="text-gray-600 mt-1">Crie laudos completos conforme NBR 14.653 com exportação em DOCX e PDF.</p>
        </div>
        <Button onClick={() => nav('/dashboard/ptam/novo')} className="bg-emerald-900 hover:bg-emerald-800 text-white"><Plus className="w-4 h-4 mr-2" />Novo PTAM</Button>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center"><BrandSpinner label="Carregando laudos…" /></div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-200">
          <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <div className="font-semibold text-gray-900">Nenhum PTAM criado ainda</div>
          <p className="text-sm text-gray-500 mt-1">Clique em "Novo PTAM" para iniciar seu primeiro laudo.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((p) => (
            <div key={p.id} className="bg-white border-gray-200 dark:bg-[#0f1420] dark:border-white/10 rounded-xl border overflow-hidden hover:shadow-md dark:hover:shadow-lg dark:hover:shadow-black/30 transition flex flex-col">
              {/* Banner de foto do imóvel */}
              <div className="relative h-[100px] bg-gray-100 dark:bg-[#141824]">
                {primeiraFotoUrl(p) ? (
                  <img
                    src={primeiraFotoUrl(p)}
                    alt={p.property_label || 'Imóvel'}
                    className="w-full h-full object-cover"
                    loading="lazy"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-300 dark:text-[#2d3348]">
                    <MapPin className="w-8 h-8" />
                  </div>
                )}
                <div className="absolute top-2 right-2">
                  <PTAMStatusBadge status={resolvePtamStatus(p)} />
                </div>
                {(p.fotos_imovel?.length || 0) > 1 && (
                  <div className="absolute bottom-1.5 right-2 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">
                    {p.fotos_imovel.length} fotos
                  </div>
                )}
                {(p.lacrado || (p.d4sign_status === 'aguardando' && p.icp_status !== 'assinado')) && (
                  <div className="absolute top-2 left-2 flex gap-1">
                    {p.lacrado && (
                      <span className="bg-blue-500/85 text-white text-[10px] px-1.5 py-0.5 rounded inline-flex items-center gap-0.5" title={p.versao_lacrada || 'Versão lacrada'}>
                        <Lock className="w-2.5 h-2.5" />Lacrado
                      </span>
                    )}
                    {p.d4sign_status === 'aguardando' && p.icp_status !== 'assinado' && (
                      <span className="bg-amber-500/85 text-white text-[10px] px-1.5 py-0.5 rounded">Aguardando</span>
                    )}
                  </div>
                )}
              </div>

              {/* Corpo do card */}
              <div className="p-4 flex flex-col flex-1">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tracking-wider">PTAM {p.number}</div>
              <div className="font-semibold text-gray-900 dark:text-white mt-1 line-clamp-1">{p.property_label || p.property_address || '(sem título)'}</div>
              {(() => {
                const r = resumoImovel(p);
                return (
                  <div className="mt-2 space-y-1">
                    {r.proprietario && (
                      <div className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300 line-clamp-1"><User className="w-3 h-3 shrink-0 text-gray-400 dark:text-slate-500" />{r.proprietario}</div>
                    )}
                    {r.endereco && (
                      <div className="flex items-start gap-1.5 text-xs text-gray-500 dark:text-slate-400 line-clamp-2"><MapPin className="w-3 h-3 shrink-0 mt-0.5 text-gray-400 dark:text-slate-500" /><span>{r.endereco}{r.matricula ? ` · Matrícula ${r.matricula}` : ''}</span></div>
                    )}
                    {!r.endereco && r.matricula && (
                      <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-slate-400 line-clamp-1"><FileText className="w-3 h-3 shrink-0 text-gray-400 dark:text-slate-500" />Matrícula {r.matricula}</div>
                    )}
                    {r.areaTxt && (
                      <div className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300"><Ruler className="w-3 h-3 shrink-0 text-gray-400 dark:text-slate-500" />Área: {r.areaTxt}</div>
                    )}
                  </div>
                );
              })()}
              <div className="mt-4 pt-4 border-t border-gray-100 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xl font-bold text-gray-900 dark:text-white tabular-nums">
                    R$ {valorPtam(p).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                    <Calendar className="w-3 h-3" />
                    {fmtDataHora(p.updated_at) || '—'}
                  </div>
                </div>
                <CirculoLateral p={p} status={resolvePtamStatus(p)} />
              </div>
              {/* Linha 1: ações principais */}
              <div className="flex gap-2 mt-4 flex-wrap">
                <Button
                  size="sm"
                  className="bg-amber-400 hover:bg-amber-500 text-emerald-950 font-semibold gap-1"
                  onClick={() => nav(`/dashboard/ptam/${p.id}`)}
                  title="Abrir / Editar"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Abrir
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  title="Visualizar PDF no navegador"
                  onClick={() => visualizarPdf(p)}
                  disabled={pdfLoading[p.id]}
                  className="gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                >
                  {pdfLoading[p.id] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                  Visualizar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  title="Exportar PDF"
                  onClick={() => downloadPdf(p)}
                  disabled={pdfLoading[p.id]}
                  className="gap-1"
                >
                  {pdfLoading[p.id] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                  PDF
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  title="Clonar PTAM"
                  onClick={() => clonar(p)}
                  disabled={cloneLoading[p.id]}
                  className="gap-1 text-amber-700 border-amber-200 hover:bg-amber-50"
                >
                  {cloneLoading[p.id] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CopyIcon className="w-3.5 h-3.5" />}
                  Clonar
                </Button>
              </div>

              {/* Linha 2: assinatura */}
              <div className="flex gap-2 mt-2 flex-wrap">
                <Button
                  size="sm"
                  variant="outline"
                  title={
                    p.icp_status === 'assinado'
                      ? 'Assinado com ICP-Brasil'
                      : p.d4sign_status === 'assinado'
                      ? 'Assinado via D4Sign'
                      : p.d4sign_status === 'aguardando'
                      ? 'Aguardando assinaturas'
                      : 'Assinar digitalmente'
                  }
                  onClick={() => setAssinaturaModal(p)}
                  className={
                    `gap-1 ${
                      p.icp_status === 'assinado'
                        ? 'text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100'
                        : p.d4sign_status === 'assinado'
                        ? 'text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                        : p.d4sign_status === 'aguardando'
                        ? 'text-amber-700 border-amber-200 hover:bg-amber-50'
                        : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                    }`
                  }
                >
                  {p.icp_status === 'assinado' ? <ShieldCheck className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {p.icp_status === 'assinado' || p.d4sign_status === 'assinado' ? 'Assinado' : 'Assinar'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  title="Assinar ICP-Brasil posicionando o carimbo (arrastar na página)"
                  onClick={() => setPosicionarModal(p)}
                  className="gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                >
                  <MapPin className="w-3.5 h-3.5" /> Posicionar
                </Button>
                {(p.icp_status === 'assinado' || p.d4sign_status === 'assinado') && (
                  <Button
                    size="sm"
                    variant="outline"
                    title="Reassinar (gera nova assinatura sobre versão atual)"
                    onClick={() => setAssinaturaModal({ ...p, icp_status: null, d4sign_status: null })}
                    className="gap-1 text-blue-700 border-blue-200 hover:bg-blue-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Re-assinar
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  title={p.recibo_emitido ? 'Recibo de honorários emitido' : 'Recibo de honorários'}
                  onClick={() => setReciboModal(p)}
                  className={`gap-1 transition-colors ${
                    p.recibo_emitido
                      ? 'text-white border-transparent bg-green-600 hover:bg-green-700'
                      : 'text-amber-800 border-amber-200 bg-amber-50 hover:bg-amber-100'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  {p.recibo_emitido ? '✓ Recibo Emitido' : 'Recibo'}
                </Button>
                {p.recibo_assinado && (
                  <Button
                    size="sm"
                    variant="outline"
                    title="Recibo assinado — abrir na aba Recibos"
                    onClick={() => (p.recibo_id ? nav(`/dashboard/recibos/${p.recibo_id}`) : nav('/dashboard/recibos'))}
                    className="gap-1 text-white border-transparent bg-green-700 hover:bg-green-800"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    ✓ Recibo Assinado
                  </Button>
                )}
                {p.icp_status === 'assinado' && (
                  <Button
                    size="sm"
                    variant="outline"
                    title="Baixar PDF assinado (ICP-Brasil)"
                    onClick={() => baixarAssinado(p)}
                    disabled={pdfLoading[p.id]}
                    className="gap-1 text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100"
                  >
                    {pdfLoading[p.id] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                    PDF Assinado
                  </Button>
                )}
                {p.icp_status === 'assinado' && (
                  <Button
                    size="sm"
                    variant="outline"
                    title="Zerar assinatura (remove o assinado para re-assinar)"
                    onClick={() => zerarAssinatura(p)}
                    className="gap-1 text-red-700 border-red-200 bg-red-50 hover:bg-red-100"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Zerar assinatura
                  </Button>
                )}
              </div>

              {/* Linha 3: envio */}
              <div className="flex gap-2 mt-2 flex-wrap">
                <Button
                  size="sm"
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white gap-1"
                  title="Enviar por WhatsApp"
                  onClick={() => enviarWhatsApp(p)}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </Button>
                <Button
                  size="sm"
                  className="flex-1 bg-sky-500 hover:bg-sky-600 text-white gap-1"
                  title="Enviar via Telegram"
                  onClick={() => setTelegramModal(p)}
                >
                  <Send className="w-3.5 h-3.5" />
                  Telegram
                </Button>
                <Button size="sm" variant="outline" title="Enviar por E-mail" onClick={() => setEmailModal(p)}
                  className="text-emerald-700 hover:bg-emerald-50 border-emerald-200">
                  <Mail className="w-3.5 h-3.5" />
                </Button>
                <Button size="sm" variant="outline" title="Enviar para assinatura (D4Sign/Clicksign/Autentique)"
                  onClick={() => setEnvioExternoModal(p)}
                  className="text-emerald-700 hover:bg-emerald-50 border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  title={p.link_publico_ativo ? "Link ativo" : "Compartilhar via link"}
                  onClick={() => p.link_publico_ativo ? setShareModal(p) : handleCompartilhar(p)}
                  disabled={shareLoading[p.id]}
                  className={p.link_publico_ativo ? "text-blue-600 border-blue-200 hover:bg-blue-50" : ""}
                >
                  {shareLoading[p.id] ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                </Button>
                <Button size="sm" variant="outline" title="Exportar DOCX" onClick={() => download(p)} disabled={docxLoading[p.id]}>
                  {docxLoading[p.id] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                </Button>
                <Button size="sm" variant="outline" className="text-red-600 hover:bg-red-50" onClick={() => remove(p.id)} title="Excluir">
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="flex justify-end mt-2 px-1">
                <button type="button" onClick={() => setLinhaTempo(p)}
                  className="text-xs text-emerald-800 hover:underline font-medium">
                  Linha do tempo
                </button>
              </div>

              {/* Controle do link: visualizações + envios + histórico */}
              {(p.link_publico_ativo || p.link_views || p.link_sends) && (
                <div className="flex items-center justify-between mt-2 px-1 text-xs text-gray-500">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1" title="Visualizações do cliente">
                      <Eye className="w-3.5 h-3.5 text-blue-500" /> {p.link_views || 0}
                    </span>
                    <span className="flex items-center gap-1" title="Envios realizados">
                      <Send className="w-3.5 h-3.5 text-emerald-600" /> {p.link_sends || 0}
                      {p.link_last_canal ? ` · ${p.link_last_canal}` : ''}
                    </span>
                  </div>
                  <button
                    onClick={() => setEventosModal(p)}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    Histórico
                  </button>
                </div>
              )}
              </div>
            </div>
          ))}
        </div>
      )}

      {linhaTempo && (
        <LinhaDoTempoEvidencias tipo="ptam" id={linhaTempo.id}
          titulo={`PTAM nº ${linhaTempo.numero_ptam || ''} — ${linhaTempo.property_label || linhaTempo.property_address || ''}`}
          onClose={() => setLinhaTempo(null)} />
      )}

      {modalPdf && (
        <div
          onClick={fecharModalPdf}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(8,14,9,0.78)', backdropFilter: 'blur(3px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(960px, 96vw)', height: 'min(92vh, 1000px)',
              background: '#14241a', borderRadius: 14, overflow: 'hidden',
              border: '1px solid rgba(76,175,80,0.22)', display: 'flex', flexDirection: 'column',
              boxShadow: '0 18px 50px rgba(0,0,0,0.55)',
            }}
          >
            <div style={{
              padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)',
              display: 'flex', alignItems: 'center', gap: 10,
            }}>
              <span style={{ fontSize: 16 }}>📄</span>
              <span style={{
                flex: 1, fontSize: 13, fontWeight: 600, color: '#E8F5E9',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {modalPdf.titulo || 'Laudo PTAM'}
              </span>
              <a
                href={modalPdf.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 12, color: '#B8860B', textDecoration: 'none',
                  border: '1px solid rgba(184,134,11,0.4)', borderRadius: 7,
                  padding: '5px 11px', whiteSpace: 'nowrap',
                }}
              >
                Abrir em nova aba
              </a>
              <button
                onClick={fecharModalPdf}
                aria-label="Fechar"
                style={{
                  width: 30, height: 30, borderRadius: 7, cursor: 'pointer',
                  background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
                  color: 'rgba(255,255,255,0.7)', fontSize: 16, lineHeight: 1,
                }}
              >
                ✕
              </button>
            </div>
            <iframe
              src={modalPdf.url}
              title="Visualizador de PDF"
              style={{ flex: 1, width: '100%', border: 'none', background: '#f5f5f0' }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

// ════════════════════════════════════════════════════════════════════════════
// Modal: Recibo de Honorários
// ════════════════════════════════════════════════════════════════════════════
const ReciboModal = ({ ptam, onClose, onGerado }) => {
  const { toast } = useToast();
  const [valor, setValor] = useState(ptam?.honorarios ? String(ptam.honorarios) : '');
  const [forma, setForma] = useState('PIX');
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [gerando, setGerando] = useState(false);
  const [reciboGerado, setReciboGerado] = useState(Boolean(ptam?.recibo_emitido));

  const handleGerar = async (e) => {
    e.preventDefault();
    const valorNum = parseFloat(String(valor).replace(',', '.'));
    if (!valorNum || valorNum <= 0) {
      toast({ title: 'Informe um valor válido', variant: 'destructive' });
      return;
    }
    setGerando(true);
    try {
      await ptamExtrasAPI.gerarRecibo(ptam.id, {
        valor_honorarios: valorNum,
        forma_pagamento: forma,
        data_pagamento: data,
      });
      toast({ title: 'Recibo gerado com sucesso!' });
      setReciboGerado(true);
      if (onGerado) onGerado();
    } catch (err) {
      toast({ title: err.response?.data?.detail || 'Erro ao gerar recibo', variant: 'destructive' });
    } finally {
      setGerando(false);
    }
  };

  const handleBaixar = async () => {
    try {
      const blob = await ptamExtrasAPI.downloadRecibo(ptam.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RECIBO_PTAM_${(ptam.numero_ptam || 'sem-numero').replace(/\//g, '-')}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      toast({ title: 'Erro ao baixar recibo', variant: 'destructive' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
          <X className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
            <Receipt className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900 text-base">Recibo de Honorários</h2>
            <p className="text-xs text-gray-500">PTAM {ptam.numero_ptam || ptam.number}</p>
          </div>
        </div>

        <form onSubmit={handleGerar} className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Valor dos honorários (R$) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={valor}
              onChange={e => setValor(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Forma de pagamento</label>
              <select
                value={forma}
                onChange={e => setForma(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:border-amber-500"
              >
                <option value="PIX">PIX</option>
                <option value="Dinheiro">Dinheiro</option>
                <option value="Transferência bancária">Transferência bancária</option>
                <option value="Boleto">Boleto</option>
                <option value="Cartão de crédito">Cartão de crédito</option>
                <option value="Cartão de débito">Cartão de débito</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Data do pagamento</label>
              <input
                type="date"
                value={data}
                onChange={e => setData(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={gerando}
            className="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold gap-2"
          >
            {gerando ? <><Loader2 className="w-4 h-4 animate-spin" />Gerando...</> : <><Receipt className="w-4 h-4" />Gerar recibo</>}
          </Button>

          {reciboGerado && (
            <Button
              type="button"
              variant="outline"
              onClick={handleBaixar}
              className="w-full gap-2 text-amber-800 border-amber-200 hover:bg-amber-50"
            >
              <Download className="w-4 h-4" />
              Baixar PDF do recibo
            </Button>
          )}
        </form>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════════════════════════════════════
// Modal: Envio via Telegram
// ════════════════════════════════════════════════════════════════════════════
const TelegramModal = ({ ptam, onClose }) => {
  const { toast } = useToast();
  const [chatId, setChatId] = useState(localStorage.getItem('avalieimob_telegram_chat_id') || '');
  const [legenda, setLegenda] = useState(`Segue o laudo PTAM ${ptam.numero_ptam || ptam.number}`);
  const [enviando, setEnviando] = useState(false);

  const handleEnviar = async (e) => {
    e.preventDefault();
    if (!chatId.trim()) {
      toast({ title: 'Informe o chat_id ou @username', variant: 'destructive' });
      return;
    }
    setEnviando(true);
    try {
      await ptamExtrasAPI.enviarTelegram(ptam.id, chatId.trim(), legenda);
      localStorage.setItem('avalieimob_telegram_chat_id', chatId.trim());
      toast({ title: 'Enviado via Telegram!' });
      onClose();
    } catch (err) {
      toast({ title: err.response?.data?.detail || 'Erro ao enviar Telegram', variant: 'destructive' });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
          <X className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-sky-100 flex items-center justify-center">
            <Send className="w-5 h-5 text-sky-600" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900 text-base">Enviar via Telegram</h2>
            <p className="text-xs text-gray-500">PTAM {ptam.numero_ptam || ptam.number}</p>
          </div>
        </div>

        <form onSubmit={handleEnviar} className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Chat ID ou @usuario <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={chatId}
              onChange={e => setChatId(e.target.value)}
              placeholder="ex: @joaosilva ou 123456789"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:border-sky-500 font-mono"
            />
            <p className="text-xs text-gray-500 mt-1">
              Pra grupo, use o ID numérico (começa com -100). O destinatário precisa ter
              iniciado conversa com o bot.
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Legenda</label>
            <textarea
              rows={3}
              value={legenda}
              onChange={(e) => setLegenda(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none focus:outline-none focus:border-sky-500"
            />
          </div>

          <Button
            type="submit"
            disabled={enviando}
            className="w-full bg-sky-500 hover:bg-sky-600 text-white font-bold gap-2"
          >
            {enviando ? <><Loader2 className="w-4 h-4 animate-spin" />Enviando...</> : <><Send className="w-4 h-4" />Enviar via Telegram</>}
          </Button>
        </form>
      </div>
    </div>
  );
};


const _CANAL_LABEL = { whatsapp: 'WhatsApp', telegram: 'Telegram', email: 'E-mail', link: 'Link' };
const _EVENTO_CFG = {
  gerado: { icon: Link2, color: 'text-gray-500', bg: 'bg-gray-100', label: 'Link gerado' },
  enviado: { icon: Send, color: 'text-emerald-600', bg: 'bg-emerald-100', label: 'Enviado' },
  visualizado: { icon: Eye, color: 'text-blue-600', bg: 'bg-blue-100', label: 'Visualizado pelo cliente' },
  desativado: { icon: X, color: 'text-red-500', bg: 'bg-red-100', label: 'Link desativado' },
};

const LinkEventosModal = ({ ptam, onClose }) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [dados, setDados] = useState(null);

  useEffect(() => {
    let alive = true;
    ptamExtrasAPI.linkEventos(ptam.id)
      .then((d) => { if (alive) setDados(d); })
      .catch((e) => toast({ title: e.response?.data?.detail || 'Erro ao carregar histórico', variant: 'destructive' }))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [ptam.id, toast]);

  const resumo = dados?.resumo || {};
  const eventos = dados?.eventos || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 relative max-h-[88vh] flex flex-col">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
          <X className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
            <Eye className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900 text-base">Controle do Link</h2>
            <p className="text-xs text-gray-500">PTAM {ptam.numero_ptam || ptam.number}</p>
          </div>
        </div>

        {/* Resumo */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="rounded-xl bg-blue-50 border border-blue-100 p-3">
            <p className="text-2xl font-bold text-blue-600">{resumo.views || 0}</p>
            <p className="text-xs text-gray-500">Visualizações do cliente</p>
            {resumo.views_last && <p className="text-[11px] text-gray-400 mt-1">Última: {fmtDataHora(resumo.views_last)}</p>}
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
            <p className="text-2xl font-bold text-emerald-600">{resumo.sends || 0}</p>
            <p className="text-xs text-gray-500">Envios realizados</p>
            {resumo.last_sent && (
              <p className="text-[11px] text-gray-400 mt-1">
                Último: {_CANAL_LABEL[resumo.last_canal] || resumo.last_canal || ''} · {fmtDataHora(resumo.last_sent)}
              </p>
            )}
          </div>
        </div>

        {/* Timeline */}
        <div className="flex-1 overflow-y-auto -mx-1 px-1">
          {loading && <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>}
          {!loading && eventos.length === 0 && (
            <div className="text-center py-10 text-gray-400 text-sm">Nenhum evento registrado ainda.</div>
          )}
          {!loading && eventos.map((ev) => {
            const cfg = _EVENTO_CFG[ev.tipo] || _EVENTO_CFG.gerado;
            const Icon = cfg.icon;
            const canal = ev.canal && ev.tipo === 'enviado' ? ` via ${_CANAL_LABEL[ev.canal] || ev.canal}` : '';
            return (
              <div key={ev.id} className="flex items-start gap-3 py-2 border-b border-gray-50 last:border-0">
                <div className={`w-8 h-8 rounded-lg ${cfg.bg} flex items-center justify-center shrink-0`}>
                  <Icon className={`w-4 h-4 ${cfg.color}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800">{cfg.label}{canal}</p>
                  {ev.destinatario && <p className="text-xs text-gray-500 truncate">Para: {ev.destinatario}</p>}
                  <p className="text-[11px] text-gray-400">{fmtDataHora(ev.created_at)}{ev.ip ? ` · ${ev.ip}` : ''}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PtamList;
