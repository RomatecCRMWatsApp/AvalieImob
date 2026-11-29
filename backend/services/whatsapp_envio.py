# @module services.whatsapp_envio — Despacho único de WhatsApp (Z-API · Meta própria · oficial Romatec)
"""Um só lugar decide por onde a mensagem sai, a partir do `cfg` devolvido por
`integracoes_util.carregar_integracoes`:

- ``romatec_oficial`` → ponte do CRM (número oficial da Romatec). Só chega aqui para a
  plataforma/conta da Romatec sem integração própria (regra em integracoes_util).
- ``meta``            → Meta Cloud API com as credenciais do próprio assinante.
- ``zapi`` (padrão)   → Z-API do assinante ou o fallback global.

Em erro da ponte NÃO repete pela Z-API (evita mensagem duplicada): o erro sobe para a
rota, que mostra ao usuário como antes.
"""
from typing import Optional

import httpx

from services import whatsapp_oficial as WO

PROVEDOR_OFICIAL = "romatec_oficial"


def provedor(cfg) -> str:
    return str((cfg or {}).get("whatsapp_provider") or "zapi").lower()


def eh_oficial(cfg) -> bool:
    return provedor(cfg) == PROVEDOR_OFICIAL


def configurado(cfg) -> bool:
    """Há por onde enviar? (oficial, Meta própria completa ou Z-API completa)."""
    cfg = cfg or {}
    p = provedor(cfg)
    if p == PROVEDOR_OFICIAL:
        return True
    if p == "meta":
        return bool(cfg.get("meta_phone_number_id") and cfg.get("meta_access_token"))
    return bool(cfg.get("zapi_instance_id") and cfg.get("zapi_token"))


def _zapi_kw(cfg) -> dict:
    return {
        "instance_id": cfg["zapi_instance_id"],
        "token": cfg["zapi_token"],
        "security_token": cfg.get("zapi_security_token"),
    }


def _resposta_oficial(j: dict) -> dict:
    out = {"provider": PROVEDOR_OFICIAL, "via": j.get("via"), "waId": j.get("waId"), "messageId": j.get("waId")}
    if j.get("via") == "pendente":
        out["aviso"] = WO.AVISO_PENDENTE
    return out


async def enviar_texto(cfg, telefone: str, texto: str, referencia: Optional[str] = None) -> dict:
    p = provedor(cfg)
    if p == PROVEDOR_OFICIAL:
        return _resposta_oficial(await WO.enviar(telefone, tipo="texto", texto=texto, referencia=referencia))
    if p == "meta":
        from services import meta_whatsapp_service as meta
        if not configurado(cfg):
            raise RuntimeError("Meta WhatsApp não configurada")
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(
                f"{meta.META_BASE}/{cfg['meta_phone_number_id']}/messages",
                headers={"Authorization": f"Bearer {cfg['meta_access_token']}", "Content-Type": "application/json"},
                json={"messaging_product": "whatsapp", "to": meta._normalize_phone(telefone),
                      "type": "text", "text": {"body": texto}},
            )
        if r.status_code >= 400:
            raise RuntimeError(f"Meta erro {r.status_code}: {r.text[:200]}")
        return {"provider": "meta", **(r.json() or {})}
    from services import zapi_service
    if not configurado(cfg):
        raise RuntimeError("Z-API não configurada")
    resp = await zapi_service.send_text(**_zapi_kw(cfg), phone=telefone, message=texto)
    return {"provider": "zapi", **(resp or {})}


async def enviar_arquivo(cfg, telefone: str, dados: bytes, nome: str, content_type: str = "application/pdf",
                         legenda: str = "", referencia: Optional[str] = None,
                         link_publico: Optional[str] = None) -> dict:
    """Documento ou imagem. Pela ponte, acima de 12 MB manda o link público em texto."""
    p = provedor(cfg)
    ct = (content_type or "application/pdf").lower()
    if p == PROVEDOR_OFICIAL:
        if len(dados or b"") > WO.LIMITE_MIDIA_BYTES:
            if not link_publico:
                raise WO.PonteErro("Arquivo acima de 12 MB para o WhatsApp oficial — gere o link público do documento e envie o link.")
            texto = f"{legenda}\n{link_publico}".strip() if legenda else link_publico
            return _resposta_oficial(await WO.enviar(telefone, tipo="texto", texto=texto, referencia=referencia))
        tipo = "imagem" if ct.startswith("image/") else "documento"
        return _resposta_oficial(await WO.enviar(
            telefone, tipo=tipo, arquivo=dados, mime=ct, nome_arquivo=nome,
            legenda=legenda or None, referencia=referencia,
        ))
    if p == "meta":
        from services import meta_whatsapp_service as meta
        if not configurado(cfg):
            raise RuntimeError("Meta WhatsApp não configurada")
        if ct == "application/pdf":
            resp = await meta.send_pdf(phone_number_id=cfg["meta_phone_number_id"], access_token=cfg["meta_access_token"],
                                       phone=telefone, pdf_bytes=dados, filename=nome, caption=legenda)
        else:
            media_id = await meta.upload_media(phone_number_id=cfg["meta_phone_number_id"],
                                               access_token=cfg["meta_access_token"], file_bytes=dados,
                                               filename=nome, mime_type=ct)
            resp = await meta.send_document(phone_number_id=cfg["meta_phone_number_id"],
                                            access_token=cfg["meta_access_token"], phone=telefone,
                                            media_id=media_id, filename=nome, caption=legenda)
        return {"provider": "meta", **(resp or {})}
    from services import zapi_service
    if not configurado(cfg):
        raise RuntimeError("Z-API não configurada")
    if ct == "application/pdf":
        resp = await zapi_service.send_document_pdf(**_zapi_kw(cfg), phone=telefone, pdf_bytes=dados,
                                                    filename=nome, caption=legenda)
    else:
        resp = await zapi_service.send_document(**_zapi_kw(cfg), phone=telefone, file_bytes=dados,
                                                filename=nome, content_type=ct, caption=legenda)
    return {"provider": "zapi", **(resp or {})}


async def enviar_pdf(cfg, telefone: str, pdf_bytes: bytes, nome: str = "documento.pdf", legenda: str = "",
                     referencia: Optional[str] = None, link_publico: Optional[str] = None) -> dict:
    return await enviar_arquivo(cfg, telefone, pdf_bytes, nome, "application/pdf", legenda,
                                referencia=referencia, link_publico=link_publico)
