# @module services.dispositivo — identificador do aparelho (FingerprintJS, MIT).
# O navegador calcula o visitorId e manda no cabeçalho `X-Dispositivo-Id`.
# O servidor NUNCA guarda o valor cru: grava um HMAC-SHA256 com segredo do servidor
# (minimização — LGPD art. 6º III). O mesmo aparelho gera sempre o mesmo hash,
# então dá para comparar sem guardar o identificador original.
#
# Usos:
#   1) Teste grátis repetido no mesmo aparelho (cadastro) — só AVISA no painel.
#   2) Trilha de autoria das assinaturas eletrônicas (folha de autoria).
#   3) Auditoria: quantos aparelhos acessam cada conta.
# Tudo best-effort: falha aqui NUNCA derruba cadastro, login ou assinatura.
import hashlib
import hmac
import logging
import os
import re
from datetime import datetime
from typing import Optional

logger = logging.getLogger(__name__)

HEADER = "x-dispositivo-id"
_VALIDO = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def _segredo() -> bytes:
    s = (os.environ.get("DISPOSITIVO_HASH_SECRET") or os.environ.get("JWT_SECRET")
         or os.environ.get("JWT_SECRET_KEY") or "avalieimob-dispositivo")
    return s.encode()


def hash_dispositivo(bruto: Optional[str]) -> Optional[str]:
    """visitorId cru → hash de 32 hex. Valor inválido → None."""
    v = (bruto or "").strip()
    if not v or not _VALIDO.match(v):
        return None
    return hmac.new(_segredo(), v.encode(), hashlib.sha256).hexdigest()[:32]


def do_request(request) -> Optional[str]:
    """Lê o cabeçalho X-Dispositivo-Id da requisição e devolve o hash."""
    try:
        return hash_dispositivo(request.headers.get(HEADER)) if request is not None else None
    except Exception:  # noqa: BLE001
        return None


def curto(h: Optional[str]) -> str:
    """Forma exibível (folha de autoria / painel): 12 primeiros caracteres."""
    return (h or "")[:12] or "-"


def modo_trial() -> str:
    """TRIAL_DISPOSITIVO_MODO: 'avisar' (padrão) ou 'desligado'.
    DECISÃO DO DONO (30/11/2026): o identificador da versão gratuita é APROXIMADO —
    serve só como evidência e alerta, NUNCA bloqueia cadastro, teste ou login sozinho.
    Não existe modo 'bloquear' de propósito."""
    m = (os.environ.get("TRIAL_DISPOSITIVO_MODO") or "avisar").strip().lower()
    return m if m in ("avisar", "desligado") else "avisar"


async def contas_com_trial_no_dispositivo(db, h: Optional[str], exceto_uid: str = "") -> list:
    """Contas que JÁ usaram teste grátis neste aparelho."""
    if not h:
        return []
    try:
        cur = db.users.find(
            {"dispositivos": h, "trial_criado_por": {"$exists": True}, "id": {"$ne": exceto_uid}},
            {"_id": 0, "id": 1, "email": 1, "name": 1})
        return [u async for u in cur][:10]
    except Exception as e:  # noqa: BLE001
        logger.warning("dispositivo: falha ao checar trial repetido: %s", e)
        return []


async def registrar(db, user_id: str, h: Optional[str], evento: str, user_agent: str = "") -> None:
    """Vincula o aparelho à conta (users.dispositivos) e atualiza o resumo em
    usuario_dispositivos (1 doc por conta+aparelho: primeiro/último uso, contagem)."""
    if not (h and user_id):
        return
    try:
        agora = datetime.utcnow()
        await db.users.update_one({"id": user_id}, {"$addToSet": {"dispositivos": h}})
        await db.usuario_dispositivos.update_one(
            {"user_id": user_id, "dispositivo": h},
            {"$set": {"ultimo_uso": agora, "ultimo_evento": evento,
                      "user_agent": (user_agent or "")[:300]},
             "$setOnInsert": {"primeiro_uso": agora},
             "$inc": {"usos": 1}},
            upsert=True)
    except Exception as e:  # noqa: BLE001
        logger.warning("dispositivo: falha ao registrar %s de %s: %s", evento, user_id, e)


async def listar(db, user_id: str) -> list:
    try:
        cur = db.usuario_dispositivos.find({"user_id": user_id}, {"_id": 0}).sort("ultimo_uso", -1)
        out = []
        async for d in cur:
            d["dispositivo"] = curto(d.get("dispositivo"))
            out.append(d)
        return out
    except Exception:  # noqa: BLE001
        return []


async def contagem_por_usuario(db) -> dict:
    """{user_id: nº de aparelhos} — para a tabela de auditoria (1 aggregate, sem N+1)."""
    try:
        cur = db.usuario_dispositivos.aggregate([{"$group": {"_id": "$user_id", "n": {"$sum": 1}}}])
        return {d["_id"]: d["n"] async for d in cur}
    except Exception:  # noqa: BLE001
        return {}
