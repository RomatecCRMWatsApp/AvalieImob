# @module routes.auth — Rotas de autenticação: registro, login e perfil do usuário autenticado
import asyncio
import hashlib
import logging
import os
import secrets
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from db import get_db
from services.auth_service import hash_password, verify_password, create_token, get_current_user_id
from models import (UserRegister, UserLogin, UserPublic, AuthResponse, UserUpdate,
                    ForgotPasswordRequest, ResetPasswordRequest)

try:
    from email_service import send_welcome_email
    _email_enabled = True
except ImportError:
    _email_enabled = False
    async def send_welcome_email(*a, **kw): pass

# Plano SEO/leads v1.0: dispatch fire-and-forget pra ZAYRA quando alguem
# cadastra. Fail-safe — se ZAYRA estiver offline, cadastro nao quebra.
from services.zayra_webhook import notify_lead
from services import acesso_log

logger = logging.getLogger("romatec")
limiter = Limiter(key_func=get_remote_address)
router = APIRouter(prefix="/auth", tags=["auth"])

# ── Blindagem de privilégio ──────────────────────────────────────────────────
# `role` é settável pelo cliente (título profissional), mas TAMBÉM decide a
# autorização admin (get_admin_user checa admin/owner/ceo). Portanto, NUNCA
# aceitar esses valores vindos do cliente — só o bootstrap/servidor os concede.
_PRIVILEGED_ROLES = {"admin", "owner", "ceo"}


def _sanitize_role(role, fallback: str = "Profissional") -> str:
    r = (str(role).strip() if role else fallback)
    return fallback if r.lower() in _PRIVILEGED_ROLES else r


# ── Bloqueio de conta (anti força-bruta) ─────────────────────────────────────
_MAX_FAILED = 6          # tentativas erradas antes de bloquear
_LOCK_MINUTES = 15       # tempo de bloqueio temporário

# ── Redefinição de senha ─────────────────────────────────────────────────────
_RESET_TTL_MIN = 30      # validade do link de redefinição


def _dias_trial_cadastro() -> int:
    """Dias de teste automático no cadastro. TRIAL_CADASTRO_DIAS=0 desliga."""
    from services.planos import dias_teste
    return dias_teste()


def _app_url() -> str:
    """Base pública canônica (força www — o apex não resolve em conexões novas)."""
    raw = (os.environ.get("APP_URL") or "https://www.romatecavalieimob.com.br").rstrip("/")
    return raw.replace("://romatecavalieimob.com.br", "://www.romatecavalieimob.com.br")


@router.post("/register", response_model=AuthResponse)
@limiter.limit("3/minute")
async def register(request: Request, data: UserRegister, db=Depends(get_db)):
    from models import User
    existing = await db.users.find_one({"email": data.email.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="E-mail já cadastrado")
    if len(data.password) < 8:
        raise HTTPException(status_code=400, detail="Senha deve ter pelo menos 8 caracteres")
    # NUNCA deixar o cliente se auto-conceder papel privilegiado (admin/owner/ceo).
    user = User(name=data.name, email=data.email.lower(), role=_sanitize_role(data.role), crea=data.crea or "")
    doc = user.model_dump()
    doc["password_hash"] = hash_password(data.password)
    # Teste grátis automático no cadastro (a página promete "7 dias grátis").
    # Mesmo formato do trial liberado pelo painel: plan_status=active + plan_expires;
    # o get_active_subscriber já expira sozinho quando a data passa.
    dias_trial = _dias_trial_cadastro()
    # Teste grátis repetido no MESMO aparelho (FingerprintJS — services.dispositivo).
    from services import dispositivo as DISP
    disp_h = DISP.do_request(request)
    if disp_h:
        doc["dispositivos"] = [disp_h]
        if dias_trial > 0 and DISP.modo_trial() != "desligado":
            anteriores = await DISP.contas_com_trial_no_dispositivo(db, disp_h)
            if anteriores:
                doc["trial_dispositivo_repetido"] = True
                doc["trial_dispositivo_contas"] = [a.get("email") for a in anteriores]
                # Só alerta: o identificador é estimado e nunca bloqueia sozinho.
                logger.warning("Cadastro com teste grátis repetido no aparelho: %s (contas: %s)",
                               data.email.lower(), doc["trial_dispositivo_contas"])
    if dias_trial > 0:
        agora = datetime.utcnow()
        expira = agora + timedelta(days=dias_trial)
        doc.update({
            "plan": "trial", "plan_status": "active", "plan_expires": expira,
            "trial": True, "trial_dias": dias_trial, "trial_inicio": agora,
            "trial_expires": expira, "trial_criado_por": "cadastro",
            "trial_observacao": "Teste automático do cadastro",
        })
    # Persiste UTM no doc do user pra historico/analytics futuros
    for k in ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "page_origin", "referrer", "phone"):
        v = getattr(data, k, None)
        if v:
            doc[k] = v
    await db.users.insert_one(doc)
    token = create_token(user.id)
    if disp_h:
        await DISP.registrar(db, user.id, disp_h, "cadastro", request.headers.get("user-agent") or "")
    if getattr(data, "atendimento_sessao_id", None):
        from routes.atendimento import marcar_conversao
        await marcar_conversao(db, data.atendimento_sessao_id, user.id, user.email)
    asyncio.create_task(send_welcome_email(user.email, user.name))
    # Plano SEO/leads v1.0: ZAYRA recebe e notifica CEO via WhatsApp+Telegram
    asyncio.create_task(notify_lead(
        event_type="cadastro",
        name=user.name,
        email=user.email,
        external_id=user.id,
        phone=data.phone,
        role=user.role,
        crea=user.crea or None,
        utm_source=data.utm_source,
        utm_medium=data.utm_medium,
        utm_campaign=data.utm_campaign,
        utm_content=data.utm_content,
        utm_term=data.utm_term,
        page_origin=data.page_origin,
        referrer=data.referrer,
    ))
    pub = {k: doc.get(k) for k in UserPublic.model_fields}
    return AuthResponse(user=UserPublic(**pub), token=token)


@router.post("/login", response_model=AuthResponse)
@limiter.limit("5/minute")
async def login(request: Request, data: UserLogin, db=Depends(get_db)):
    u = await db.users.find_one({"email": data.email.lower()})
    now = datetime.now(timezone.utc)

    # Conta temporariamente bloqueada por tentativas erradas? (anti força-bruta,
    # POR CONTA — imune a troca de IP e a proxy compartilhado).
    if u:
        lock_until = u.get("lock_until")
        if lock_until is not None and lock_until.tzinfo is None:
            lock_until = lock_until.replace(tzinfo=timezone.utc)
        if lock_until and lock_until > now:
            mins = max(1, int((lock_until - now).total_seconds() // 60) + 1)
            raise HTTPException(
                status_code=429,
                detail=f"Muitas tentativas de senha. Conta bloqueada por segurança. "
                       f"Tente novamente em {mins} min.")

    if not u or not verify_password(data.password, u.get("password_hash", "")):
        # Conta um erro de senha (só p/ conta existente, p/ não rastrear e-mails aleatórios).
        if u:
            falhas = int(u.get("failed_logins") or 0) + 1
            upd = {"failed_logins": falhas, "last_failed_login": now}
            if falhas >= _MAX_FAILED:
                upd["lock_until"] = now + timedelta(minutes=_LOCK_MINUTES)
                upd["failed_logins"] = 0
                logger.warning("Login bloqueado por tentativas: user=%s", u.get("id"))
            await db.users.update_one({"id": u["id"]}, {"$set": upd})
        raise HTTPException(status_code=401, detail="Credenciais inválidas")

    # Sucesso → zera contador/bloqueio.
    if u.get("failed_logins") or u.get("lock_until"):
        await db.users.update_one({"id": u["id"]}, {"$set": {"failed_logins": 0, "lock_until": None}})
    token = create_token(u["id"])
    # Auditoria de acesso (best-effort — nunca bloqueia o login).
    await acesso_log.registrar_login(
        db, u["id"],
        ip=(request.client.host if request and request.client else None),
        user_agent=(request.headers.get("user-agent") if request else None),
    )
    from services import dispositivo as DISP
    await DISP.registrar(db, u["id"], DISP.do_request(request), "login",
                         request.headers.get("user-agent") or "")
    defaults = {"crea": "", "role": "user", "plan": "mensal", "plan_status": "inactive", "plan_expires": None, "company": "", "bio": "", "company_logo": None}
    pub = UserPublic(**{k: u.get(k) if u.get(k) is not None else defaults.get(k, "") for k in UserPublic.model_fields})
    return AuthResponse(user=pub, token=token)


@router.post("/forgot-password")
@limiter.limit("4/minute")
async def forgot_password(request: Request, data: ForgotPasswordRequest, db=Depends(get_db)):
    """Solicita link de redefinição por e-mail. Resposta SEMPRE genérica (anti-enumeração
    — não revela se o e-mail existe)."""
    email = data.email.lower().strip()
    u = await db.users.find_one({"email": email})
    if u:
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        expires = datetime.now(timezone.utc) + timedelta(minutes=_RESET_TTL_MIN)
        await db.users.update_one({"id": u["id"]}, {"$set": {
            "reset_token_hash": token_hash, "reset_token_expires": expires}})
        reset_url = f"{_app_url()}/redefinir-senha/{token}"
        try:
            from email_service import send_password_reset_email
            asyncio.create_task(send_password_reset_email(u.get("email"), u.get("name") or "", reset_url))
        except Exception as e:  # noqa: BLE001
            logger.error("Falha ao enfileirar e-mail de redefinição: %s", e)
    return {"ok": True, "message": "Se o e-mail estiver cadastrado, enviamos um link de redefinição."}


@router.post("/reset-password", response_model=AuthResponse)
@limiter.limit("6/minute")
async def reset_password(request: Request, data: ResetPasswordRequest, db=Depends(get_db)):
    """Redefine a senha usando o token do e-mail (válido 30 min). Loga automaticamente."""
    if len(data.password) < 8:
        raise HTTPException(status_code=400, detail="Senha deve ter pelo menos 8 caracteres")
    token_hash = hashlib.sha256((data.token or "").encode()).hexdigest()
    now = datetime.now(timezone.utc)
    u = await db.users.find_one({"reset_token_hash": token_hash})
    exp = u.get("reset_token_expires") if u else None
    if exp is not None and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if not u or not exp or exp < now:
        raise HTTPException(status_code=400, detail="Link inválido ou expirado. Solicite um novo.")
    await db.users.update_one({"id": u["id"]}, {
        "$set": {"password_hash": hash_password(data.password), "failed_logins": 0, "lock_until": None},
        "$unset": {"reset_token_hash": "", "reset_token_expires": ""},
    })
    logger.info("Senha redefinida via e-mail: user=%s", u.get("id"))
    token = create_token(u["id"])
    defaults = {"crea": "", "role": "user", "plan": "mensal", "plan_status": "inactive", "plan_expires": None, "company": "", "bio": "", "company_logo": None}
    pub = UserPublic(**{k: u.get(k) if u.get(k) is not None else defaults.get(k, "") for k in UserPublic.model_fields})
    return AuthResponse(user=pub, token=token)


@router.get("/me", response_model=UserPublic)
async def me(request: Request, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    u = await db.users.find_one({"id": uid})
    if not u:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    # /auth/me roda a cada abertura do app → registra o aparelho (auditoria).
    from services import dispositivo as DISP
    _h = DISP.do_request(request)
    if _h:
        await DISP.registrar(db, uid, _h, "abertura", request.headers.get("user-agent") or "")
    defaults = {"crea": "", "role": "user", "plan": "mensal", "plan_status": "inactive", "plan_expires": None, "company": "", "bio": "", "company_logo": None}
    fields = {k: u.get(k) if u.get(k) is not None else defaults.get(k, "") for k in UserPublic.model_fields}
    return UserPublic(**fields)


@router.put("/me", response_model=UserPublic)
async def update_me(data: UserUpdate, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    u = await db.users.find_one({"id": uid})
    if not u:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    raw = data.model_dump()
    updates = {k: v for k, v in raw.items() if v is not None or k == "company_logo"}
    # Blindagem: NUNCA permitir que o usuário eleve o próprio privilégio via /auth/me.
    if "role" in updates and str(updates.get("role") or "").strip().lower() in _PRIVILEGED_ROLES:
        updates.pop("role", None)
    if updates:
        await db.users.update_one({"id": uid}, {"$set": updates})
    u = await db.users.find_one({"id": uid})
    fields = {k: u.get(k) for k in UserPublic.model_fields}
    return UserPublic(**fields)
