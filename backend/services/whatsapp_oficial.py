# @module services.whatsapp_oficial — Ponte para o WhatsApp oficial da Romatec (via CRM)
"""Envia mensagens pelo número oficial da Romatec (WhatsApp Business API da Meta),
que mora no Romatec CRM. O AvalieImob não fala com a Meta: chama a ponte

    POST {ROMATEC_CRM_PONTE_URL}/api/integracoes/whatsapp-oficial/enviar
    GET  {ROMATEC_CRM_PONTE_URL}/api/integracoes/whatsapp-oficial/mensagens

assinada com HMAC-SHA256 hex de "{timestamp}.{conteudo}" usando o MESMO segredo do
SSO/provisionamento (ROMATEC_CRM_INTEGRACAO_SECRET). No POST o conteúdo é o corpo
JSON bruto; no GET é o caminho + query.

Uso restrito: só a plataforma e a conta da Romatec (ver integracoes_util). Assinante
com integração própria e a prospecção continuam fora daqui.

Sem `from __future__ import annotations` (padrão do projeto em módulos usados por rotas).
"""
import base64
import hashlib
import hmac
import json
import os
import time
from typing import Optional
from urllib.parse import urlencode

import httpx
import logging

logger = logging.getLogger("romatec")

CAMINHO = "/api/integracoes/whatsapp-oficial"
LIMITE_MIDIA_BYTES = 12 * 1024 * 1024  # a ponte recusa mídia acima de 12 MB
LIMITE_TEXTO = 4000

AVISO_PENDENTE = "Enviado — o arquivo chega quando o cliente responder a mensagem."


class PonteErro(Exception):
    """Falha da ponte com mensagem legível (nunca contém o segredo)."""


def _base() -> str:
    return (os.environ.get("ROMATEC_CRM_PONTE_URL") or "https://romateccrm.com").strip().rstrip("/")


def _segredo() -> str:
    return (os.environ.get("ROMATEC_CRM_INTEGRACAO_SECRET") or "").strip()


def ponte_ativa() -> bool:
    return (os.environ.get("WHATSAPP_VIA_PONTE") or "").strip() == "1" and bool(_segredo())


def _cabecalhos(conteudo: str, ts: Optional[str] = None) -> dict:
    ts = ts or str(int(time.time()))
    sig = hmac.new(_segredo().encode("utf-8"), f"{ts}.{conteudo}".encode("utf-8"), hashlib.sha256).hexdigest()
    return {"X-Romatec-Origem": "avalieimob", "X-Romatec-Timestamp": ts, "X-Romatec-Signature": sig}


def _so_digitos(telefone: str) -> str:
    return "".join(c for c in str(telefone or "") if c.isdigit())


_MSG_STATUS = {
    400: "Dados inválidos para o WhatsApp oficial",
    401: "Falha de configuração da ponte do WhatsApp oficial (segredo ou horário). Avise o administrador.",
    502: "O WhatsApp (Meta) recusou a mensagem",
    503: "A ponte do WhatsApp oficial está desligada no CRM",
}


# Códigos de erro da Meta mais comuns -> explicação para o usuário.
_META_CODIGOS = {
    "131047": "passaram mais de 24 h desde a última mensagem do cliente; a Meta só aceita mensagem "
              "livre dentro da janela de 24 h (peça para o cliente responder ou use um modelo aprovado)",
    "131026": "o número não recebe mensagens (não tem WhatsApp ou bloqueou o número oficial)",
    "131051": "tipo de mensagem não suportado",
    "131053": "o arquivo não pôde ser enviado (formato ou tamanho)",
    "131049": "a Meta segurou a mensagem para proteger a qualidade do número; tente mais tarde",
    "131056": "muitas mensagens para o mesmo número em pouco tempo",
    "131030": "o número não está na lista de teste do app da Meta",
    "470": "passaram mais de 24 h desde a última mensagem do cliente (janela de atendimento fechada)",
    "100": "parâmetro inválido no envio",
}


def _detalhe_meta(j: dict) -> str:
    """Extrai o motivo da recusa em qualquer formato que a ponte devolver."""
    j = j or {}
    cand = []
    for k in ("erro", "error", "motivo", "mensagem", "message", "detail", "detalhe"):
        v = j.get(k)
        if isinstance(v, dict):
            cand.append(str(v.get("message") or v.get("error_user_msg") or v.get("title") or ""))
            cod = v.get("code") or v.get("codigo")
            if cod is not None:
                cand.append(f"código {cod}")
        elif v:
            cand.append(str(v))
    for k in ("codigo", "code", "metaCode", "codigoMeta"):
        if j.get(k) is not None:
            cand.append(f"código {j.get(k)}")
    texto = " · ".join(c for c in cand if c)
    for cod, expl in _META_CODIGOS.items():
        if cod in texto:
            return f"{expl} ({texto[:200]})" if texto else expl
    return texto[:300]


def _erro(status: int, j: dict) -> PonteErro:
    base = _MSG_STATUS.get(status, f"Ponte do WhatsApp oficial indisponível (HTTP {status})")
    if status == 401:
        return PonteErro(base)
    detalhe = _detalhe_meta(j)
    if not detalhe:
        try:
            logger.warning("Ponte WhatsApp oficial HTTP %s sem motivo legível: %s",
                           status, json.dumps(j, ensure_ascii=False)[:500])
        except Exception:
            pass
        return PonteErro(base)
    return PonteErro(f"{base}: {detalhe}")


def _json(r) -> dict:
    try:
        if "application/json" in (r.headers.get("content-type") or ""):
            return r.json() or {}
    except Exception:  # noqa: BLE001
        pass
    return {}


async def enviar(
    telefone: str,
    *,
    tipo: str = "texto",
    texto: Optional[str] = None,
    arquivo: Optional[bytes] = None,
    mime: Optional[str] = None,
    nome_arquivo: Optional[str] = None,
    legenda: Optional[str] = None,
    referencia: Optional[str] = None,
) -> dict:
    """Envia pela ponte. Devolve {ok, via, waId}. Levanta PonteErro em qualquer falha."""
    tel = _so_digitos(telefone)
    if len(tel) < 10:
        raise ValueError("Telefone inválido")
    corpo = {"telefone": tel, "tipo": tipo, "referencia": referencia}
    if tipo == "texto":
        corpo["texto"] = (texto or "")[:LIMITE_TEXTO]
    else:
        if not arquivo:
            raise ValueError("Arquivo vazio")
        if len(arquivo) > LIMITE_MIDIA_BYTES:
            raise PonteErro("Arquivo acima de 12 MB para o WhatsApp oficial")
        corpo.update(
            arquivoBase64=base64.b64encode(arquivo).decode("ascii"),
            mime=mime, nomeArquivo=nome_arquivo, legenda=legenda,
        )
    bruto = json.dumps({k: v for k, v in corpo.items() if v is not None}, ensure_ascii=False)
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(
                f"{_base()}{CAMINHO}/enviar",
                content=bruto.encode("utf-8"),
                headers={"Content-Type": "application/json", **_cabecalhos(bruto)},
            )
    except httpx.HTTPError as e:
        raise PonteErro(f"Ponte do WhatsApp oficial indisponível ({type(e).__name__})") from e
    j = _json(r)
    if r.status_code != 200 or not j.get("ok"):
        raise _erro(r.status_code, j)
    return j


async def mensagens(desde: Optional[str] = None, telefone: Optional[str] = None,
                    limite: Optional[int] = None) -> list:
    """Histórico (envios do AvalieImob + respostas dos mesmos telefones)."""
    q = urlencode({k: v for k, v in {"desde": desde, "telefone": telefone, "limite": limite}.items() if v})
    caminho = f"{CAMINHO}/mensagens{'?' + q if q else ''}"
    try:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.get(f"{_base()}{caminho}", headers=_cabecalhos(caminho))
    except httpx.HTTPError as e:
        raise PonteErro(f"Ponte do WhatsApp oficial indisponível ({type(e).__name__})") from e
    j = _json(r)
    if r.status_code != 200 or not j.get("ok"):
        raise _erro(r.status_code, j)
    return list(j.get("mensagens") or [])
