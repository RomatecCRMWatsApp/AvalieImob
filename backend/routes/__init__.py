# @module routes — Pacote de rotas FastAPI; importa todos os routers para registro no app
from routes.auth import router as auth_router
from routes.users import router as users_router
from routes.ptam import router as ptam_router
from routes.locacao import router as locacao_router
from routes.garantias import router as garantias_router
from routes.semoventes import router as semoventes_router
from routes.payments import router as payments_router
from routes.uploads import router as uploads_router
from routes.admin import router as admin_router
from routes.dashboard import router as dashboard_router
from routes.ai import router as ai_router
from routes.imoveis_crm import router as imoveis_crm_router
from routes.email import router as email_router
from routes.perfil_avaliador import router as perfil_avaliador_router
from routes.clients import router as clients_router
from routes.properties import router as properties_router
from routes.evaluations import router as evaluations_router
from routes.tvi import router as tvi_router
from routes.maps import router as maps_router
from routes.cnd import router as cnd_router
from routes.scraper import router as scraper_router
from routes.search import router as search_router
from routes.assinatura import router as assinatura_router
from routes.samples import router as samples_router
from routes.cub import router as cub_router
from routes.sigef import router as sigef_router
from routes.zonas import router as zonas_router
from routes.contratos import router as contratos_router
from routes.certificados import router as certificados_router
from routes.integracoes import router as integracoes_router
from routes.recibos import router as recibos_router
from routes.incra import router as incra_router
from routes.consulta import router as consulta_router
from routes.branding import router as branding_router
from routes.zayra import router as zayra_router
from routes.galeria import router as galeria_router
from routes.conformidade import router as conformidade_router
from routes.amostras_mercado import router as amostras_mercado_router
from routes.cupons import router as cupons_router
from routes.propostas import router as propostas_router
from routes.perfis_corretor import router as perfis_corretor_router
from routes.testemunhas import router as testemunhas_router
from routes.contratos_exclusividade import (
    router as contratos_exclusividade_router,
    router_publico as contratos_exclusividade_publico_router,
)
from routes.assinatura_cliente import (
    router as assinatura_cliente_router,
    router_publico as assinatura_cliente_publico_router,
)
from routes.documentos_assinatura import router as documentos_assinatura_router
from routes.documentos_externos import router as documentos_externos_router
from routes.documentos_externos_publico import router_publico as documentos_externos_publico_router
from routes.avaliacao_publica import router as avaliacao_publica_router
from routes.atendimento import router as atendimento_router, admin_router as admin_atendimento_router
from routes.admin_leads import router as admin_leads_router
from routes.admin_ia import router as admin_ia_router
from routes.admin_whatsapp_oficial import router as admin_whatsapp_oficial_router
from routes.nfse import router as nfse_router
from routes.georef import router as georef_router
from routes.geo_urbano import router as geo_urbano_router
from routes.geo_urbano_publico import router_publico as geo_urbano_publico_router
from routes.onr_sigri import router as onr_sigri_router
from routes.testemunha_assinatura import (
    router as testemunha_assinatura_router,
    router_publico as testemunha_assinatura_publico_router,
)
from routes.prospeccao import router as prospeccao_router
from routes.reativacao import router as reativacao_router, router_publico as reativacao_publico_router
from routes.instagram import router as instagram_router
from routes.assinatura_externa import (
    router as assinatura_externa_router,
    router_publico as assinatura_externa_publico_router,
)
from routes.novidades import router as novidades_router
from routes.trials import router as trials_router
from routes.inferencia import router as inferencia_router
from routes.integracoes_romatec import router as integracoes_romatec_router
from routes.inss_obra import router as inss_obra_router
from routes.blog_metricas import router as blog_metricas_router
from routes.privacidade import router as privacidade_router, admin_router as privacidade_admin_router
from routes.processos import router as processos_router
from routes.receita_rtc import router as receita_rtc_router, router_assinante as receita_rtc_assinante_router
from routes.integracoes_romatec_rtc import router as integracoes_romatec_rtc_router

all_routers = [
    blog_metricas_router, privacidade_router, privacidade_admin_router,
    processos_router, receita_rtc_router, receita_rtc_assinante_router, integracoes_romatec_rtc_router,
    auth_router, users_router, ptam_router, locacao_router,
    garantias_router, semoventes_router, payments_router,
    uploads_router, admin_router, dashboard_router, ai_router,
    imoveis_crm_router, email_router, perfil_avaliador_router,
    clients_router, properties_router, evaluations_router,
    tvi_router, maps_router, cnd_router, scraper_router,
    search_router, assinatura_router, samples_router, cub_router,
    sigef_router, zonas_router, contratos_router, certificados_router,
    integracoes_router, recibos_router, incra_router,
    consulta_router, branding_router, zayra_router, galeria_router,
    conformidade_router, amostras_mercado_router, cupons_router,
    propostas_router, perfis_corretor_router, testemunhas_router,
    contratos_exclusividade_router, contratos_exclusividade_publico_router,
    assinatura_cliente_router, assinatura_cliente_publico_router,
    documentos_assinatura_router,
    documentos_externos_router,
    documentos_externos_publico_router,
    avaliacao_publica_router,
    atendimento_router,
    admin_atendimento_router,
    admin_leads_router,
    admin_ia_router,
    admin_whatsapp_oficial_router,
    nfse_router,
    georef_router,
    geo_urbano_router,
    geo_urbano_publico_router,
    onr_sigri_router,
    testemunha_assinatura_router,
    testemunha_assinatura_publico_router,
    prospeccao_router,
    reativacao_router,
    reativacao_publico_router,
    instagram_router,
    assinatura_externa_router,
    assinatura_externa_publico_router,
    novidades_router,
    trials_router,
    inferencia_router,
    integracoes_romatec_router,
    inss_obra_router,
]
