/* eslint-disable no-unused-vars */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import MenuDrawer from '../components/shell/MenuDrawer';
import '../styles/av-shell.css';
import { Link, NavLink, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Building2, BarChart3, FileText,
  CreditCard, Settings, LogOut, Menu, X, Bell, FileCheck2, Globe,
  Search, ChevronDown, User, Shield, Beef, Award, Home, ClipboardCheck, FileSearch, FileSignature, Receipt, Palette, ShieldCheck, CalendarClock
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { APP_VERSION, BUILD_DATE } from '../version';
import Sidebar from '../components/Sidebar';
import HeaderClock from '../components/common/HeaderClock';
import TopBar from '../components/TopBar';
import { BRAND } from '../mock/mock';
import RomaIAAvatar from '../components/common/RomaIAAvatar';
import { Button } from '../components/ui/button';
import { useNovidades } from '../hooks/useNovidades';
import ReleaseModal from '../components/dashboard/novidades/ReleaseModal';
import SinoNovidades from '../components/dashboard/novidades/SinoNovidades';
import NovidadesPage from '../components/dashboard/novidades/NovidadesPage';
import NovidadesAdmin from './admin/NovidadesAdmin';

import DashOverview from '../components/dashboard/DashOverview';
import Clients from '../components/dashboard/Clients';
import Properties from '../components/dashboard/Properties';
import Evaluations from '../components/dashboard/Evaluations';
import Samples from '../components/dashboard/Samples';
import AIAssistant from '../components/dashboard/AIAssistant';
import SubscriptionPage from '../components/dashboard/SubscriptionPage';
import ConfiguracaoInicial from './ConfiguracaoInicial';
import SettingsPage from '../components/dashboard/SettingsPage';
import AssinaturaExternaConfig from '../components/dashboard/AssinaturaExternaConfig';
import AssinaturasPage from '../components/dashboard/assinatura/AssinaturasPage';
import PerfilAvaliador from '../components/dashboard/PerfilAvaliador';
import AdminIncra from '../components/dashboard/incra/AdminIncra';
import InferenciaList from '../components/dashboard/inferencia/InferenciaList';
import InferenciaWizard from '../components/dashboard/inferencia/InferenciaWizard';
import CuponsAdmin from './admin/CuponsAdmin';
import TrialBanner from '../components/dashboard/TrialBanner';
import UsuariosAdmin from './admin/UsuariosAdmin';
import LeadsAdmin from './admin/LeadsAdmin';
import ReceitaRtcAdmin from './admin/ReceitaRtcAdmin';
import PrivacidadeAdmin from './admin/PrivacidadeAdmin';
import DanfseTemas from './admin/DanfseTemas';
import NfseEmissao from './admin/NfseEmissao';
import DivulgacaoPage from './admin/DivulgacaoPage';
import EmailDiagnostico from './admin/EmailDiagnostico';
import IaUsoAdmin from './admin/IaUsoAdmin';
import WhatsAppOficialAdmin from './admin/WhatsAppOficialAdmin';
import ProspeccaoPage from './admin/ProspeccaoPage';
import InstagramStudio from '../components/dashboard/instagram/InstagramStudio';
import PropostasList from '../components/dashboard/propostas/PropostasList';
import PropostaForm from '../components/dashboard/propostas/PropostaForm';
import PtamList from '../components/dashboard/ptam/PtamList';
import PtamWizard from '../components/dashboard/ptam/PtamWizard';
import GarantiasList from '../components/dashboard/garantias/GarantiasList';
import GarantiaWizard from '../components/dashboard/garantias/GarantiaWizard';
import SemoventesList from '../components/dashboard/semoventes/SemoventesList';
import SemoventeWizard from '../components/dashboard/semoventes/SemoventeWizard';
import LocacaoList from '../components/dashboard/locacao/LocacaoList';
import LocacaoWizard from '../components/dashboard/locacao/LocacaoWizard';
import TVIList from '../components/dashboard/tvi/TVIList';
import TVINew from '../components/dashboard/tvi/TVINew';
import TVIForm from '../components/dashboard/tvi/TVIForm';
import VistoriaCampo from '../components/dashboard/tvi/VistoriaCampo';
import ProcessosList from '../components/dashboard/processos/ProcessosList';
import ProcessoDetalhe from '../components/dashboard/processos/ProcessoDetalhe';
import CNDConsulta from '../components/dashboard/cnd/CNDConsulta';
import CNDHistorico from '../components/dashboard/cnd/CNDHistorico';
import ConsultaPage from '../components/dashboard/consulta/ConsultaPage';
import GlobalSearch from '../components/common/GlobalSearch';
import ContratosList from '../components/dashboard/contratos/ContratosList';
import ContratoWizard from '../components/dashboard/contratos/ContratoWizard';
import DocumentosList from '../components/dashboard/documentos/DocumentosList';
import DocumentosExternosList from '../components/dashboard/documentos-externos/DocumentosExternosList';
import ContratoExclusividadeList from '../components/dashboard/contratos-exclusividade/ContratoExclusividadeList';
import ContratoExclusividadeWizard from '../components/dashboard/contratos-exclusividade/ContratoExclusividadeWizard';
import RecibosList from '../components/dashboard/recibos/RecibosList';
import ReciboWizard from '../components/dashboard/recibos/ReciboWizard';
import BrandingWizard from '../components/dashboard/branding/BrandingWizard';
import PainelConformidade from '../components/dashboard/conformidade/PainelConformidade';
import FotosWidget from '../components/common/FotosWidget';
import GeorefList from '../components/dashboard/topografia/GeorefList';
import GeorefWizard from '../components/dashboard/topografia/GeorefWizard';
import GeoUrbanoList from '../components/dashboard/topografia/GeoUrbanoList';
import GeoUrbanoWizard from '../components/dashboard/topografia/GeoUrbanoWizard';
import OnrSigriPage from '../components/dashboard/topografia/OnrSigriPage';
import InssObraPage from '../components/dashboard/inss-obra/InssObraPage';

/* ─── Brand ─────────────────────────────────────────────── */
const GOLD       = '#D4A830';
const DARK_GREEN = '#1B4D1B';

/* ─── Navigation groups ─────────────────────────────────── */
const NAV_GROUPS = [
  {
    label: null,
    items: [
      { to: '/dashboard',           icon: LayoutDashboard, label: 'Visão Geral',       end: true },
    ],
  },
  {
    label: 'Cadastros',
    items: [
      { to: '/dashboard/clientes',  icon: Users,           label: 'Clientes' },
      { to: '/dashboard/imoveis',   icon: Building2,       label: 'Imóveis e Garantias' },
      { to: '/dashboard/amostras',  icon: BarChart3,       label: 'Amostras' },
    ],
  },
  {
    label: 'Laudos',
    items: [
      { to: '/dashboard/processos',  icon: CalendarClock, label: 'Processos e Agenda' },
      { to: '/dashboard/ptam',       icon: FileCheck2, label: 'PTAM (Laudos)' },
      { to: '/dashboard/garantias',  icon: Shield,     label: 'Aval. de Garantias' },
      { to: '/dashboard/semoventes', icon: Beef,       label: 'Semoventes' },
      { to: '/dashboard/locacao',    icon: Home,       label: 'Aval. Locacao' },
      { to: '/dashboard/tvi',        icon: ClipboardCheck, label: 'Kit TVI' },
      { to: '/dashboard/laudos',     icon: FileText,   label: 'Avaliações' },
    ],
  },
  {
    label: 'Contratos',
    items: [
      { to: '/dashboard/propostas', icon: FileText, label: 'Propostas', badge: 'NOVO' },
      { to: '/dashboard/contratos', icon: FileSignature, label: 'Contratos', badge: 'NOVO' },
      { to: '/dashboard/contratos-exclusivos', icon: FileSignature, label: 'Exclusividade', badge: 'NOVO' },
      { to: '/dashboard/documentos', icon: FileSignature, label: 'Assinar Documentos', badge: 'NOVO' },
      { to: '/dashboard/recibos',   icon: Receipt,       label: 'Recibos',   badge: 'NOVO' },
    ],
  },
  {
    label: 'Ferramentas',
    items: [
      { to: '/dashboard/ia',        custom: 'roma_ia', label: 'Roma_IA' },
      { to: '/dashboard/consulta',  icon: Building2,    label: 'Consulta CNPJ/CPF' },
      { to: '/dashboard/cnd',       icon: FileSearch,  label: 'Certidões CND' },
      { to: '/dashboard/admin/incra', icon: BarChart3, label: 'Tabelas INCRA' },
    ],
  },
  {
    label: 'Conta',
    items: [
      { to: '/dashboard/curriculo',  icon: Award,      label: 'Meu Currículo' },
      { to: '/dashboard/conformidade', icon: ShieldCheck, label: 'Conformidade', badge: 'NOVO' },
      { to: '/dashboard/marca',      icon: Palette,    label: 'Marca (White-label)', badge: 'NOVO' },
      { to: '/dashboard/assinatura-digital', icon: FileSignature, label: 'Assinatura Digital', badge: 'NOVO' },
      { to: '/dashboard/assinaturas', icon: FileSignature, label: 'Assinaturas', badge: 'NOVO' },
      { to: '/dashboard/assinatura', icon: CreditCard, label: 'Assinatura' },
      { to: '/dashboard/novidades',  icon: Bell,       label: 'Novidades' },
      { to: '/dashboard/config',     icon: Settings,   label: 'Configurações' },
    ],
  },
];

/* ─── Sidebar nav link ───────────────────────────────────── */
const SideLink = ({ item, onClick, onAvatarClick }) => {
  const Icon = item.icon;
  
  // Item customizado Roma_IA
  if (item.custom === 'roma_ia') {
    return (
      <NavLink
        to={item.to}
        end={item.end}
        onClick={onClick}
        className={({ isActive }) =>
          `group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150
           ${isActive
             ? 'shadow-md font-semibold'
             : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
           }`
        }
        style={({ isActive }) => isActive ? { background: GOLD, color: DARK_GREEN, borderLeft: `4px solid #FFFFFF`, paddingLeft: '8px', boxShadow: '0 2px 8px rgba(212,168,48,0.45)' } : {}}
      >
        {({ isActive }) => (
          <>
            <div
              className="cursor-pointer hover:scale-110 transition-transform"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onAvatarClick?.();
              }}
            >
              <RomaIAAvatar state={isActive ? 'speaking' : 'idle'} size="sm" />
            </div>
            <div className="flex flex-col leading-none">
              <span className={isActive ? 'font-bold' : ''}>Roma_IA</span>
              <span className="text-[10px] opacity-70">Especialista NBR 14.653</span>
            </div>
          </>
        )}
      </NavLink>
    );
  }
  
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onClick}
      className={({ isActive }) =>
        `group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150
         ${isActive
           ? 'shadow-md font-semibold'
           : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
         }`
      }
      style={({ isActive }) => isActive ? { background: GOLD, color: DARK_GREEN, borderLeft: `4px solid #FFFFFF`, paddingLeft: '8px', boxShadow: '0 2px 8px rgba(212,168,48,0.45)' } : {}}
    >
      {({ isActive }) => (
        <>
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors
                        ${isActive ? '' : 'bg-transparent group-hover:bg-white/10'}`}
            style={isActive ? { background: DARK_GREEN } : {}}
          >
            <Icon
              className="w-4 h-4"
              style={{ color: isActive ? GOLD : undefined }}
            />
          </div>
          <span className={isActive ? 'font-bold' : ''}>{item.label}</span>
            {item.badge && (
              <span className="ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 tracking-widest">
                {item.badge}
              </span>
            )}
        </>
      )}
    </NavLink>
  );
};

/* ─── Avatar dropdown ────────────────────────────────────── */
const AvatarMenu = ({ user, onLogout }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const initial = user?.name?.[0]?.toUpperCase() || 'U';

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-gray-100 transition-colors focus:outline-none"
      >
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white"
          style={{ background: DARK_GREEN }}
        >
          {initial}
        </div>
        <div className="hidden sm:block text-left">
          <div className="text-sm font-semibold text-gray-800 leading-tight">{user?.name?.split(' ')[0]}</div>
          <div className="text-[10px] text-gray-400 leading-tight capitalize">{user?.role || 'Avaliador'}</div>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-52 bg-white border border-gray-200 rounded-2xl shadow-xl py-1.5 z-50">
          <div className="px-4 py-2.5 border-b border-gray-100">
            <div className="text-sm font-semibold text-gray-900">{user?.name}</div>
            <div className="text-xs text-gray-400 truncate">{user?.email}</div>
          </div>
          <NavLink
            to="/dashboard/curriculo"
            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            onClick={() => setOpen(false)}
          >
            <Award className="w-4 h-4 text-gray-400" /> Meu Currículo
          </NavLink>
          <NavLink
            to="/dashboard/config"
            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            onClick={() => setOpen(false)}
          >
            <User className="w-4 h-4 text-gray-400" /> Meu perfil
          </NavLink>
          <NavLink
            to="/dashboard/assinatura"
            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            onClick={() => setOpen(false)}
          >
            <CreditCard className="w-4 h-4 text-gray-400" /> Assinatura
          </NavLink>
          <div className="border-t border-gray-100 mt-1 pt-1">
            <button
              onClick={() => { setOpen(false); onLogout(); }}
              className="flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors w-full text-left"
            >
              <LogOut className="w-4 h-4" /> Sair
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ─── Notification button ────────────────────────────────── */
const NotifButton = () => {
  const [seen, setSeen] = useState(false);
  return (
    <button
      onClick={() => setSeen(true)}
      className="relative w-9 h-9 rounded-xl hover:bg-gray-100 flex items-center justify-center transition-colors"
      title="Notificações"
    >
      <Bell className="w-4 h-4 text-gray-500" />
      {!seen && (
        <span
          className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full border-2 border-white"
          style={{ background: GOLD }}
        />
      )}
    </button>
  );
};

/* ─── Dashboard shell ────────────────────────────────────── */
const Dashboard = () => {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const nov = useNovidades();
  const [sinoOpen, setSinoOpen] = useState(false);

  const menuBtnRef = useRef(null);
  const fecharMenu = useCallback(() => {
    setMobileOpen(false);
    // devolve o foco ao botão que abriu o menu
    setTimeout(() => menuBtnRef.current?.focus(), 0);
  }, []);

  const handleLogout = () => {
    logout();
    nav('/');
  };

  return (
    <div className="av-shell min-h-screen flex">
      <a href="#av-conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] av-btn av-btn-gold">
        Pular para o conteúdo
      </a>

      {/* ── Menu lateral fixo (desktop ≥ 1024px) ── */}
      <aside className="hidden lg:block sticky top-0 h-screen flex-shrink-0">
        <Sidebar user={user} onLogout={handleLogout} />
      </aside>

      {/* ── Drawer do menu (mobile/tablet < 1024px) ── */}
      <MenuDrawer open={mobileOpen} onClose={fecharMenu}>
        <Sidebar user={user} onLogout={handleLogout} onNavigate={fecharMenu} onClose={fecharMenu} width="100%" />
      </MenuDrawer>
      {/* legado-sidebar-inicio */}
      <aside style={{ display: 'none' }}>
        {/* Logo (sobre fundo branco do gradiente — sem corte grosseiro) */}
        <div className="px-3 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
          <Link to="/dashboard" className="flex items-center flex-1" onClick={() => setMobileOpen(false)}>
            <img src={BRAND.logo} alt="AvalieImob" className="h-28 w-full object-contain object-left" />
          </Link>
          <button
            className="lg:hidden w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/5 transition-colors"
            onClick={() => setMobileOpen(false)}
          >
            <X className="w-4 h-4" style={{ color: DARK_GREEN }} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group, gi) => (
            <div key={gi}>
              {group.label && (
                <div
                  className="text-[9px] tracking-[0.18em] font-bold uppercase px-3 mb-1.5"
                  style={{ color: 'rgba(255,255,255,0.35)' }}
                >
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map(item => (
                  <SideLink 
                    key={item.to} 
                    item={item} 
                    onClick={() => setMobileOpen(false)} 
                    onAvatarClick={item.custom === 'roma_ia' ? () => setShowWelcomeModal(true) : undefined}
                  />
                ))}
              </div>
            </div>
          ))}

          {/* External link */}
          <div className="pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-emerald-100/60
                         hover:bg-white/10 hover:text-white transition-all"
            >
              <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-transparent hover:bg-white/10">
                <Globe className="w-4 h-4" />
              </div>
              Nossos Serviços
            </Link>
          </div>
        </nav>

        {/* User footer */}
        <div className="px-4 pb-5 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-white/10 transition-colors mb-2">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0"
              style={{ background: GOLD, color: DARK_GREEN }}
            >
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-white truncate">{user?.name}</div>
              <div className="text-[11px] truncate capitalize" style={{ color: 'rgba(255,255,255,0.45)' }}>
                {user?.role || 'Avaliador'}
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium
                       text-red-300/80 hover:bg-red-900/30 hover:text-red-200 transition-all"
          >
            <LogOut className="w-4 h-4" /> Sair da conta
          </button>
        </div>
      </aside>


      {/* ── Main content ── */}
      <main className="flex-1 min-w-0 flex flex-col">

        {/* ── TopBar dark ── */}
        <TopBar
          onMenu={() => setMobileOpen(true)}
          menuOpen={mobileOpen}
          menuButtonRef={menuBtnRef}
          searchSlot={<GlobalSearch />}
          notifCount={nov.count}
          onNotif={() => setSinoOpen((o) => !o)}
          user={{
            name: user?.name || 'Usuário',
            role: user?.role || 'Admin',
            initials: (user?.name || 'U').split(' ').filter(Boolean).slice(0, 2).map((n) => n[0]).join('').toUpperCase(),
          }}
          onLogout={handleLogout}
          onProfile={() => nav('/dashboard/config')}
          version={APP_VERSION}
          deployDate={BUILD_DATE}
        />

        {/* ── Central de Novidades: sino + modal de release ── */}
        <SinoNovidades open={sinoOpen} onClose={() => setSinoOpen(false)}
          itens={nov.historico.length ? nov.historico : nov.pendentes} />
        <ReleaseModal itens={nov.pendentes.filter((n) => n.bloqueante)}
          onVisualizar={nov.visualizar} onDispensar={nov.dispensar} onCta={nov.clicarCta} />

        {/* ── Page content ── */}
        <div id="av-conteudo" tabIndex={-1} className="av-content flex-1 min-w-0 p-4 sm:p-6 lg:p-8 outline-none">
          <TrialBanner />
          <Routes>
            <Route index element={<DashOverview />} />
            <Route path="clientes"    element={<Clients />} />
            <Route path="imoveis"     element={<Properties />} />
            <Route path="amostras"    element={<Samples />} />
            <Route path="inferencia"      element={<InferenciaList />} />
            <Route path="inferencia/:id"  element={<InferenciaWizard />} />
            <Route path="ptam"        element={<PtamList />} />
            <Route path="ptam/:id"    element={<PtamWizard />} />
            <Route path="garantias"        element={<GarantiasList />} />
            <Route path="garantias/nova"   element={<GarantiaWizard />} />
            <Route path="garantias/:id"    element={<GarantiaWizard />} />
            <Route path="semoventes"        element={<SemoventesList />} />
            <Route path="semoventes/nova"   element={<SemoventeWizard />} />
            <Route path="semoventes/:id"    element={<SemoventeWizard />} />
            <Route path="locacao"           element={<LocacaoList />} />
            <Route path="locacao/nova"      element={<LocacaoWizard />} />
            <Route path="locacao/:id"       element={<LocacaoWizard />} />
            <Route path="propostas"            element={<PropostasList />} />
            <Route path="propostas/nova/:subtipo" element={<PropostaForm />} />
            <Route path="propostas/:id"        element={<PropostaForm />} />
            <Route path="tvi"              element={<TVIList />} />
            <Route path="tvi/nova"         element={<TVINew />} />
            <Route path="tvi/campo"        element={<VistoriaCampo />} />
            <Route path="processos"        element={<ProcessosList />} />
            <Route path="processos/:id"    element={<ProcessoDetalhe />} />
            <Route path="tvi/:id"          element={<TVIForm />} />
            <Route path="cnd"              element={<CNDConsulta />} />
            <Route path="cnd/historico"    element={<CNDHistorico />} />
            <Route path="consulta"         element={<ConsultaPage />} />
            <Route path="contratos"        element={<ContratosList />} />
            <Route path="contratos-exclusivos" element={<ContratosList tipoFixo="exclusividade" titulo="Exclusividade + Procuração" descricao="Contratos de exclusividade de venda (art. 726 CC) com procuração vinculada, assinatura do cliente e ICP-Brasil." ctaLabel="Novo Contrato de Exclusividade" />} />
            <Route path="documentos"       element={<DocumentosList />} />
            <Route path="documentos-externos" element={<DocumentosExternosList />} />
            <Route path="contratos/novo"   element={<ContratoWizard />} />
            <Route path="contratos/:id"    element={<ContratoWizard />} />
            <Route path="exclusividade"        element={<ContratoExclusividadeList />} />
            <Route path="exclusividade/novo"   element={<ContratoExclusividadeWizard />} />
            <Route path="exclusividade/:id"    element={<ContratoExclusividadeWizard />} />
            <Route path="recibos"        element={<RecibosList />} />
            <Route path="recibos/novo"   element={<ReciboWizard />} />
            <Route path="recibos/:id"    element={<ReciboWizard />} />
            <Route path="laudos"      element={<Evaluations />} />
            <Route path="ia"          element={<AIAssistant />} />
            <Route path="curriculo"   element={<PerfilAvaliador />} />
            <Route path="assinatura"  element={<SubscriptionPage />} />
            <Route path="configuracao-inicial" element={<ConfiguracaoInicial />} />
            <Route path="config"      element={<SettingsPage />} />
            <Route path="assinatura-digital" element={<AssinaturaExternaConfig />} />
            <Route path="assinaturas" element={<AssinaturasPage />} />
            <Route path="marca"       element={<BrandingWizard />} />
            <Route path="novidades"   element={<NovidadesPage />} />
            <Route path="admin/novidades" element={<NovidadesAdmin />} />
            <Route path="conformidade" element={<PainelConformidade />} />
            <Route path="admin/incra" element={<AdminIncra />} />
            <Route path="admin/cupons" element={<CuponsAdmin />} />
            <Route path="admin/acessos-teste" element={<CuponsAdmin abaInicial="trials" />} />
            <Route path="admin/usuarios" element={<UsuariosAdmin />} />
            <Route path="admin/leads" element={<LeadsAdmin />} />
            <Route path="admin/receita-rtc" element={<ReceitaRtcAdmin />} />
            <Route path="admin/privacidade" element={<PrivacidadeAdmin />} />
            <Route path="admin/danfse" element={<DanfseTemas />} />
            <Route path="admin/nfse-emissao" element={<NfseEmissao />} />
            <Route path="admin/divulgacao" element={<DivulgacaoPage />} />
            <Route path="admin/email" element={<EmailDiagnostico />} />
            <Route path="admin/ia" element={<IaUsoAdmin />} />
            <Route path="admin/whatsapp-oficial" element={<WhatsAppOficialAdmin />} />
            <Route path="admin/prospeccao" element={<ProspeccaoPage />} />
            <Route path="admin/instagram" element={<InstagramStudio />} />
            <Route path="topografia/georef"      element={<GeorefList />} />
            <Route path="topografia/georef/novo" element={<GeorefWizard />} />
            <Route path="topografia/georef/:id"  element={<GeorefWizard />} />
            <Route path="topografia/geo-urbano"      element={<GeoUrbanoList />} />
            <Route path="topografia/geo-urbano/novo" element={<GeoUrbanoWizard />} />
            <Route path="topografia/geo-urbano/:id"  element={<GeoUrbanoWizard />} />
            <Route path="topografia/onr-sigri"       element={<OnrSigriPage />} />
            <Route path="inss-obra"                  element={<InssObraPage />} />
            <Route path="inss-obra/:id"              element={<InssObraPage />} />
            <Route path="*"            element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
      </main>

      {/* Aba lateral: Galeria de Fotos (câmera + GPS/UTM + overlay white-label) */}
      <FotosWidget />

      {/* Modal de Boas-Vindas Roma_IA */}
      {showWelcomeModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" 
          onClick={() => setShowWelcomeModal(false)}
        >
          <div 
            className="relative bg-white rounded-2xl shadow-2xl overflow-hidden max-w-md w-full mx-4" 
            onClick={e => e.stopPropagation()}
          >
            {/* Header com botão fechar */}
            <div className="absolute top-3 right-3 z-10">
              <button 
                onClick={() => setShowWelcomeModal(false)}
                className="w-8 h-8 rounded-full bg-black/20 hover:bg-black/40 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
            
            {/* Vídeo de Boas-Vindas com Áudio - Suporte MP4/WebM */}
            <div className="relative aspect-square bg-emerald-900">
              <video
                autoPlay
                muted={videoMuted}
                playsInline
                loop
                className="w-full h-full object-cover"
                onError={(e) => {
                  // Fallback se o vídeo não existir
                  e.target.style.display = 'none';
                  e.target.nextSibling.style.display = 'flex';
                }}
              >
                <source src="/brand/roma_ia_animated_bem_vindo.MP4" type="video/mp4" />
                <source src="/brand/roma_ia_animated_bem_vindo.mp4" type="video/mp4" />
                <source src="/brand/roma_ia_animated_bem_vindo.webm" type="video/webm" />
                Seu navegador não suporta vídeo.
              </video>
              
              {/* Botão Ativar Som */}
              {videoMuted && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setVideoMuted(false);
                  }}
                  className="absolute bottom-4 right-4 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-full text-sm font-medium shadow-lg transition-colors flex items-center gap-2"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  </svg>
                  Ativar Som
                </button>
              )}
              
              <div className="absolute inset-0 hidden items-center justify-center bg-emerald-900 text-white text-center p-6">
                <div>
                  <RomaIAAvatar state="speaking" size="lg" />
                  <p className="mt-4 text-lg font-semibold">Olá! Sou a Roma_IA</p>
                  <p className="text-sm text-emerald-200 mt-2">Sua especialista em avaliação imobiliária</p>
                </div>
              </div>
            </div>
            
            {/* Conteúdo */}
            <div className="p-6 text-center">
              <h2 className="text-xl font-bold text-gray-900 mb-2">Bem-vindo à Roma_IA!</h2>
              <p className="text-gray-600 text-sm mb-4">
                Sou sua assistente especializada em NBR 14.653. Posso ajudar com:
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs text-gray-500 mb-6">
                <div className="bg-gray-50 rounded-lg p-2">✓ Aperfeiçoar laudos</div>
                <div className="bg-gray-50 rounded-lg p-2">✓ Gerar fundamentações</div>
                <div className="bg-gray-50 rounded-lg p-2">✓ Análises SWOT</div>
                <div className="bg-gray-50 rounded-lg p-2">✓ Memoriais descritivos</div>
              </div>
              <Button 
                onClick={() => {
                  setShowWelcomeModal(false);
                  nav('/dashboard/ia');
                }}
                className="w-full bg-emerald-900 hover:bg-emerald-800 text-white"
              >
                Começar a conversar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
