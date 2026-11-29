# @module routes.admin_whatsapp_oficial — Histórico do WhatsApp oficial da Romatec (ponte do CRM)
"""Painel administrativo: o que o AvalieImob enviou pelo número oficial da Romatec,
situação de entrega e as respostas dos mesmos telefones. Só leitura — responder é na
Caixa de entrada do CRM.

Sem `from __future__ import annotations` (padrão do projeto em rotas).
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from dependencies import get_admin_user
from services import whatsapp_oficial as WO

logger = logging.getLogger("romatec")

router = APIRouter(
    prefix="/admin/whatsapp-oficial",
    tags=["Admin · WhatsApp oficial"],
    dependencies=[Depends(get_admin_user)],
)


@router.get("")
async def historico(dias: int = Query(30, ge=1, le=365), telefone: Optional[str] = None,
                    limite: int = Query(500, ge=1, le=2000)):
    if not WO.ponte_ativa():
        return {"ativa": False, "mensagens": [],
                "aviso": "Ponte desligada. Ligue com WHATSAPP_VIA_PONTE=1 no Railway."}
    desde = (datetime.now(timezone.utc) - timedelta(days=dias)).strftime("%Y-%m-%d")
    tel = "".join(c for c in (telefone or "") if c.isdigit()) or None
    try:
        msgs = await WO.mensagens(desde=desde, telefone=tel, limite=limite)
    except WO.PonteErro as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"ativa": True, "desde": desde, "mensagens": msgs}
