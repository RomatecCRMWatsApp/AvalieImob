# @module routes.perfil_avaliador — CRUD do perfil profissional do avaliador
import uuid
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from db import get_db
from dependencies import serialize_doc
from services.auth_service import get_current_user_id
from models import PerfilAvaliadorBase, PerfilAvaliador

router = APIRouter(tags=["perfil-avaliador"])


class CartaoRegularidadeBody(BaseModel):
    cartao_regularidade_b64: Optional[str] = None
    cartao_regularidade_link: Optional[str] = None
    cartao_regularidade_anexar: Optional[bool] = None


class CertidaoRegularidadeBody(BaseModel):
    certidao_regularidade_b64: Optional[str] = None
    certidao_regularidade_validade: Optional[str] = None
    certidao_regularidade_link: Optional[str] = None
    certidao_regularidade_anexar: Optional[bool] = None


class CertificadoCnaiBody(BaseModel):
    certificado_cnai_b64: Optional[str] = None
    certificado_cnai_anexar: Optional[bool] = None


def _campos_arquivo_regularidade(prefix: str, b64) -> dict:
    """Converte o arquivo recebido (imagem OU PDF) nos campos de armazenamento do perfil.
    PDF → páginas-imagem em {prefix}_paginas_b64; imagem → {prefix}_b64; "" remove ambos."""
    from services.cartao_regularidade import is_pdf_b64, pdf_b64_to_paginas_png_b64
    if b64 == "":
        return {f"{prefix}_b64": "", f"{prefix}_paginas_b64": []}
    if is_pdf_b64(b64):
        return {f"{prefix}_paginas_b64": pdf_b64_to_paginas_png_b64(b64), f"{prefix}_b64": ""}
    return {f"{prefix}_b64": b64, f"{prefix}_paginas_b64": []}


@router.get("/perfil-avaliador")
async def get_perfil_avaliador(uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    doc = await db.perfil_avaliador.find_one({"user_id": uid})
    if not doc:
        return PerfilAvaliador(user_id=uid).model_dump(mode="json")
    return serialize_doc(doc)


@router.put("/perfil-avaliador")
async def update_perfil_avaliador(body: PerfilAvaliadorBase, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    now = datetime.utcnow()
    data = body.model_dump(mode="json")
    data["user_id"] = uid
    data["updated_at"] = now
    existing = await db.perfil_avaliador.find_one({"user_id": uid})
    if existing:
        await db.perfil_avaliador.update_one({"user_id": uid}, {"$set": data})
        doc = await db.perfil_avaliador.find_one({"user_id": uid})
    else:
        data["id"] = str(uuid.uuid4())
        data["created_at"] = now
        await db.perfil_avaliador.insert_one(data)
        doc = await db.perfil_avaliador.find_one({"user_id": uid})
    return serialize_doc(doc)


@router.put("/perfil-avaliador/cartao-regularidade")
async def set_cartao_regularidade(body: CartaoRegularidadeBody,
                                  uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Salva SÓ o Cartão de Regularidade (CRECI) no perfil — sem mexer no resto.
    Aceita IMAGEM (PNG/JPG/WEBP) ou PDF — o PDF é convertido em páginas-imagem (frente/verso)."""
    upd = {"updated_at": datetime.utcnow()}
    if body.cartao_regularidade_link is not None:
        upd["cartao_regularidade_link"] = body.cartao_regularidade_link
    if body.cartao_regularidade_anexar is not None:
        upd["cartao_regularidade_anexar"] = body.cartao_regularidade_anexar
    if body.cartao_regularidade_b64 is not None:
        upd.update(_campos_arquivo_regularidade("cartao_regularidade", body.cartao_regularidade_b64))
    await db.perfil_avaliador.update_one(
        {"user_id": uid},
        {"$set": upd, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": datetime.utcnow()}},
        upsert=True,
    )
    doc = await db.perfil_avaliador.find_one({"user_id": uid})
    return serialize_doc(doc)


@router.put("/perfil-avaliador/carimbo-qualidades")
async def set_carimbo_qualidades(body: dict, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Salva as QUALIDADES do carimbo do ICP (lista de {label, value}) — o usuário edita
    os papéis em que pode assinar (TTI/Agrimensura/Edificações/…)."""
    itens = (body or {}).get("carimbo_qualidades") or []
    limpos = []
    for it in itens:
        if not isinstance(it, dict):
            continue
        lab = str(it.get("label") or "").strip()
        val = str(it.get("value") or "").strip()
        if lab:
            limpos.append({"label": lab[:80], "value": val[:200]})
    await db.perfil_avaliador.update_one(
        {"user_id": uid},
        {"$set": {"carimbo_qualidades": limpos[:12], "updated_at": datetime.utcnow()},
         "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": datetime.utcnow()}},
        upsert=True,
    )
    doc = await db.perfil_avaliador.find_one({"user_id": uid})
    return serialize_doc(doc)


@router.put("/perfil-avaliador/assinatura-tecnico")
async def set_assinatura_tecnico(body: dict, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Salva a assinatura GRÁFICA do responsável técnico (PNG transparente). É carimbada
    automaticamente no Memorial do Geo Urbano ao gerar/enviar às partes (o ICP sela depois).
    Aceita dataURL ou base64 puro; "" remove."""
    raw = (body or {}).get("assinatura_b64")
    val = "" if not raw else str(raw).split(",")[-1]
    await db.perfil_avaliador.update_one(
        {"user_id": uid},
        {"$set": {"assinatura_tecnico_b64": val, "updated_at": datetime.utcnow()},
         "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": datetime.utcnow()}},
        upsert=True,
    )
    doc = await db.perfil_avaliador.find_one({"user_id": uid})
    return serialize_doc(doc)


@router.put("/perfil-avaliador/assinatura-tecnico-pos")
async def set_assinatura_tecnico_pos(body: dict, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Posição/dimensão da firma gráfica do RT no Memorial: {largura, align, dx, dy}.
    largura em pt (60–320); align ∈ left|center|right; dx/dy deslocamento fino em pt."""
    b = body or {}
    try:
        largura = max(60.0, min(320.0, float(b.get("largura") or 150)))
    except (TypeError, ValueError):
        largura = 150.0
    align = b.get("align") if b.get("align") in ("left", "center", "right") else "left"

    def _f(v, lo, hi):
        try:
            return max(lo, min(hi, float(v or 0)))
        except (TypeError, ValueError):
            return 0.0
    pos = {"largura": largura, "align": align, "dx": _f(b.get("dx"), -200, 200), "dy": _f(b.get("dy"), -40, 80)}
    await db.perfil_avaliador.update_one(
        {"user_id": uid},
        {"$set": {"assinatura_tecnico_pos": pos, "updated_at": datetime.utcnow()},
         "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": datetime.utcnow()}},
        upsert=True,
    )
    return serialize_doc(await db.perfil_avaliador.find_one({"user_id": uid}))


@router.put("/perfil-avaliador/certidao-regularidade")
async def set_certidao_regularidade(body: CertidaoRegularidadeBody,
                                    uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Salva SÓ a Certidão de Regularidade (CRECI) no perfil — gerada on-line, com validade.
    Aceita IMAGEM ou PDF (convertido em páginas-imagem)."""
    upd = {"updated_at": datetime.utcnow()}
    if body.certidao_regularidade_validade is not None:
        upd["certidao_regularidade_validade"] = body.certidao_regularidade_validade
    if body.certidao_regularidade_link is not None:
        upd["certidao_regularidade_link"] = body.certidao_regularidade_link
    if body.certidao_regularidade_anexar is not None:
        upd["certidao_regularidade_anexar"] = body.certidao_regularidade_anexar
    leitura = None
    if body.certidao_regularidade_b64 is not None:
        upd.update(_campos_arquivo_regularidade("certidao_regularidade", body.certidao_regularidade_b64))
        if body.certidao_regularidade_b64:
            # Lê a validade/emissão/código direto do arquivo — o usuário não precisa digitar.
            import asyncio
            from services.certidao_creci import ler_certidao
            leitura = await asyncio.to_thread(ler_certidao, body.certidao_regularidade_b64)
            if leitura.get("validade") and body.certidao_regularidade_validade is None:
                upd["certidao_regularidade_validade"] = leitura["validade"]
            for k in ("emitida_em", "codigo"):
                if leitura.get(k):
                    upd[f"certidao_regularidade_{k}"] = leitura[k]
    await db.perfil_avaliador.update_one(
        {"user_id": uid},
        {"$set": upd, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": datetime.utcnow()}},
        upsert=True,
    )
    doc = serialize_doc(await db.perfil_avaliador.find_one({"user_id": uid}))
    if leitura is not None:
        doc["certidao_leitura"] = leitura
    return doc


@router.put("/perfil-avaliador/certificado-cnai")
async def set_certificado_cnai(body: CertificadoCnaiBody,
                               uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Salva o Certificado CNAI (miniatura no currículo do PTAM). Aceita IMAGEM ou PDF."""
    upd = {"updated_at": datetime.utcnow()}
    if body.certificado_cnai_anexar is not None:
        upd["certificado_cnai_anexar"] = body.certificado_cnai_anexar
    if body.certificado_cnai_b64 is not None:
        upd.update(_campos_arquivo_regularidade("certificado_cnai", body.certificado_cnai_b64))
    await db.perfil_avaliador.update_one(
        {"user_id": uid},
        {"$set": upd, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": datetime.utcnow()}},
        upsert=True,
    )
    doc = await db.perfil_avaliador.find_one({"user_id": uid})
    return serialize_doc(doc)


@router.get("/perfil-avaliador/completude")
async def completude(uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """O que ainda falta configurar. Alimenta o assistente pós-pagamento E o
    aviso ao gerar PTAM — fonte única, para as duas listas nunca divergirem."""
    from services.completude_perfil import calcular

    perfil = await db.perfil_avaliador.find_one({"user_id": uid}) or {}

    # Logo e certificado ICP vivem fora do perfil.
    tem_logo = False
    try:
        b = await db.tenant_branding.find_one({"user_id": uid}, {"logo_url": 1})
        tem_logo = bool(b and b.get("logo_url"))
    except Exception:
        pass

    tem_cert = False
    try:
        tem_cert = await db.certificados.count_documents({"user_id": uid}) > 0
    except Exception:
        pass

    integ = {}
    try:
        integ = await db.integracoes.find_one({"user_id": uid}) or {}
    except Exception:
        pass

    return calcular(perfil, tem_logo=tem_logo, tem_certificado_icp=tem_cert,
                    integracoes=integ)


# ── Conferência facial: foto do perfil × cartão CRECI (ou CNH enviada na hora) ──
async def _bytes_da_foto(db, ref) -> Optional[bytes]:
    """foto_perfil pode ser id de db.images, data-URI ou URL /api/upload/image/{id}."""
    import base64
    from services import image_store
    r = str(ref or "")
    if not r:
        return None
    if r.startswith("data:"):
        try:
            return base64.b64decode(r.split(",", 1)[1])
        except Exception:  # noqa: BLE001
            return None
    img_id = r.rstrip("/").split("/")[-1]
    doc = await db.images.find_one({"id": img_id})
    return await image_store.bytes_do_doc(doc) if doc else None


@router.post("/perfil-avaliador/conferir-rosto")
async def conferir_rosto(body: dict, uid: str = Depends(get_current_user_id), db=Depends(get_db)):
    """Compara o rosto da foto do perfil com o do cartão CRECI (frente) ou com uma
    foto da CNH enviada no corpo (`documento_base64`). Grava só o RESULTADO
    (estimado) — nem imagem nem vetor do rosto. Não bloqueia nada: é um selo."""
    import asyncio
    from fastapi import HTTPException
    from services import rosto as ROSTO
    perfil = await db.perfil_avaliador.find_one({"user_id": uid}) or {}
    foto = await _bytes_da_foto(db, perfil.get("foto_perfil"))
    if not foto:
        raise HTTPException(status_code=422, detail="Envie primeiro a sua foto de perfil (Meu Currículo).")
    doc_b64 = (body or {}).get("documento_base64")
    origem = "cnh"
    if not doc_b64:
        paginas = perfil.get("cartao_regularidade_paginas_b64") or []
        doc_b64 = (paginas[0] if paginas else None) or perfil.get("cartao_regularidade_b64")
        origem = "cartao_creci"
    documento = ROSTO._b64_para_bytes(doc_b64)
    if not documento:
        raise HTTPException(status_code=422, detail="Envie o cartão do CRECI em Configurações ou uma foto da sua CNH.")
    if not ROSTO.disponivel():
        raise HTTPException(status_code=503, detail="Verificação facial indisponível no servidor no momento.")
    r = await asyncio.to_thread(ROSTO.comparar, foto, documento, False)
    resultado = {"resultado": r["resultado"], "rotulo": r["rotulo"], "similaridade": r["similaridade"],
                 "documento": origem, "em": datetime.utcnow().isoformat()}
    await db.perfil_avaliador.update_one({"user_id": uid}, {"$set": {"verificacao_facial": resultado}}, upsert=True)
    return resultado
