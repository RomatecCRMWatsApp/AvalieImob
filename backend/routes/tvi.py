# @module routes.tvi — CRUD do Kit TVI (Termo de Vistoria de Imóvel)
import asyncio
import base64
import logging
import uuid
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from pymongo import ReturnDocument

from db import get_db
from pymongo.errors import DuplicateKeyError
from dependencies import get_active_subscriber, serialize_doc
from models.tvi import (
    VistoriaBase, Vistoria,
    VistoriaPhoto, VistoriaSignature, VistoriaShare,
    PhotoUploadRequest, SignatureRequest, VistoriaShareBase, GpsCoord,
)
from pdf.tvi_pdf import generate_tvi_pdf
from docx_gen.tvi_docx import generate_tvi_docx
from services import image_store
from services.tvi_share import enviar_tvi_email, gerar_link_whatsapp
from services.upload_security import detect_content_type, normalize_filename
from models.averbacao import catalogos_averbacao, calcular_averbacao
from services.vistoria_averbacao_relatorio import gerar_relatorio_averbacao
from pdf.vistoria_averbacao_pdf import generate_averbacao_pdf
from docx_gen.vistoria_averbacao_docx import generate_averbacao_docx


class ShareEmailRequest(BaseModel):
    destinatario: str          # email do destinatário
    nome_dest: Optional[str] = ""
    download_url: Optional[str] = ""


class ShareWhatsAppRequest(BaseModel):
    telefone: Optional[str] = ""   # com DDD+DDI, ex: "5598999990000"
    download_url: Optional[str] = ""

router = APIRouter(tags=["tvi"])
logger = logging.getLogger("romatec")

# Mapeamento ramo (seed v2) → categoria (frontend)
RAMO_MAP = {
    "GERAL": "Geral", "LOCACAO": "Locação", "RURAL": "Rural",
    "REGULARIZACAO": "Regularização", "OBRAS": "Obras",
    "JUDICIAL/PERICIAL": "Judicial", "SEGURANÇA/SINISTROS": "Segurança",
    "COMERCIAL/INDUSTRIAL": "Comercial", "INSTALAÇÕES": "Instalações",
    "COMPLEMENTARES": "Complementares",
}


# ── Numeração automática TVI-XXXX/AAAA ─────────────────────────────────────
async def _next_tvi_numero(db) -> str:
    ano = datetime.utcnow().year
    result = await db.counters.find_one_and_update(
        {"_id": f"tvi_numero_{ano}"},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return f"TVI-{result['seq']:04d}/{ano}"


# ── Modelos de formulário ───────────────────────────────────────────────────
@router.get("/tvi/models")
async def list_tvi_models(
    categoria: Optional[str] = None,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Lista todos os modelos TVI, agrupados por categoria."""
    query: dict = {"ativo": True}
    if categoria:
        # Busca tanto por categoria quanto por ramo (match reverso)
        ramo_keys = [k for k, v in RAMO_MAP.items() if v.lower().startswith(categoria.lower())]
        or_conds = [{"categoria": {"$regex": f"^{categoria}", "$options": "i"}}]
        for rk in ramo_keys:
            or_conds.append({"ramo": rk})
        query["$or"] = or_conds
    docs = await db.vistoria_models.find(query).sort("categoria", 1).to_list(200)
    for d in docs:
        d.pop("_id", None)
        # Normaliza: v2 usa 'ramo', frontend espera 'categoria'
        if not d.get("categoria") and d.get("ramo"):
            d["categoria"] = RAMO_MAP.get(d["ramo"], d["ramo"])
    # Agrupa por categoria
    grouped: dict = {}
    for d in docs:
        cat = d.get("categoria") or d.get("ramo", "OUTROS")
        grouped.setdefault(cat, []).append(d)
    return {"categorias": grouped, "total": len(docs)}


# ── Catálogos da Vistoria de Obra para Averbação (fonte única) ─────────────
@router.get("/tvi/catalogos/averbacao")
async def get_catalogos_averbacao(uid: str = Depends(get_active_subscriber)):
    """Etapas (com pesos), documentos registrais, sistemas e patologias — o
       front nunca hardcoda catálogos."""
    return catalogos_averbacao()


@router.get("/tvi/models/{model_id}")
async def get_tvi_model(
    model_id: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Retorna modelo com campos (inclui campos_especificos)."""
    doc = await db.vistoria_models.find_one({"id": model_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Modelo TVI não encontrado")
    doc.pop("_id", None)
    return doc


# ── Vistorias ───────────────────────────────────────────────────────────────
@router.post("/tvi/vistoria", response_model=Vistoria, status_code=201)
async def create_vistoria(
    data: VistoriaBase,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    # Idempotência da fila offline: o aparelho gera um client_id por vistoria e o
    # reenvia em cada tentativa. Se a 1ª tentativa chegou e só a resposta se perdeu,
    # devolvemos a vistoria já criada em vez de criar outra.
    client_id = (getattr(data, "client_id", None) or "").strip() or None
    if client_id:
        existente = await db.vistorias.find_one({"user_id": uid, "client_id": client_id})
        if existente:
            return Vistoria(**serialize_doc(existente))
    numero = await _next_tvi_numero(db)
    payload = data.model_dump()
    if client_id:
        payload["client_id"] = client_id
    payload["numero_tvi"] = numero
    if payload.get("averbacao"):
        payload["averbacao"] = calcular_averbacao(payload["averbacao"])
    # Enrich with model info
    modelo = await db.vistoria_models.find_one({"id": data.model_id})
    if modelo:
        payload["modelo_nome"] = modelo.get("nome", "")
        ramo = modelo.get("ramo", "")
        payload["categoria"] = modelo.get("categoria") or RAMO_MAP.get(ramo, ramo)
    v = Vistoria(user_id=uid, **payload)
    try:
        await db.vistorias.insert_one(v.model_dump())
    except DuplicateKeyError:
        # duas tentativas simultâneas com o mesmo client_id (índice único parcial)
        existente = await db.vistorias.find_one({"user_id": uid, "client_id": client_id})
        if existente:
            return Vistoria(**serialize_doc(existente))
        raise
    return v


@router.get("/tvi/vistorias")
async def list_vistorias(
    status: Optional[str] = None,
    model_id: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    query: dict = {"user_id": uid}
    if status:
        query["status"] = status
    if model_id:
        query["model_id"] = model_id
    cursor = db.vistorias.find(query).sort("updated_at", -1).skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    for d in docs:
        d.pop("_id", None)
    total = await db.vistorias.count_documents(query)
    return {"items": docs, "total": total, "skip": skip, "limit": limit}


@router.get("/tvi/vistoria/{vid}", response_model=Vistoria)
async def get_vistoria(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    return Vistoria(**serialize_doc(doc))


@router.put("/tvi/vistoria/{vid}", response_model=Vistoria)
async def update_vistoria(
    vid: str,
    data: VistoriaBase,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    updates = data.model_dump()
    updates["updated_at"] = datetime.utcnow()
    # Preserva número
    if doc.get("numero_tvi") and not updates.get("numero_tvi"):
        updates["numero_tvi"] = doc["numero_tvi"]
    # Cálculos da averbação SEMPRE server-side (fonte da verdade).
    if updates.get("averbacao"):
        updates["averbacao"] = calcular_averbacao(updates["averbacao"])
    await db.vistorias.update_one({"id": vid}, {"$set": updates})
    new_doc = await db.vistorias.find_one({"id": vid})
    return Vistoria(**serialize_doc(new_doc))


@router.delete("/tvi/vistoria/{vid}")
async def delete_vistoria(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    res = await db.vistorias.delete_one({"id": vid, "user_id": uid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    # Remove documentos relacionados
    await db.vistoria_photos.delete_many({"vistoria_id": vid})
    await db.vistoria_signatures.delete_many({"vistoria_id": vid})
    return {"ok": True}


# ── Fotos ───────────────────────────────────────────────────────────────────
ALLOWED_IMG = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_TVI_PHOTO_SIZE_BYTES = 5 * 1024 * 1024

@router.post("/tvi/vistoria/{vid}/photos", status_code=201)
async def add_photos(
    vid: str,
    files: List[UploadFile] = File(...),
    ambiente: str = Form("Geral"),
    legenda: str = Form(""),
    gps_lat: Optional[float] = Form(None),
    gps_lng: Optional[float] = Form(None),
    timestamp: Optional[str] = Form(None),
    client_photo_id: Optional[str] = Form(None),
    borrar_rostos: bool = Form(True),
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")

    # Idempotência da fila offline (uma foto por envio quando há client_photo_id).
    client_photo_id = (client_photo_id or "").strip() or None
    if client_photo_id:
        ja = await db.vistoria_photos.find_one(
            {"vistoria_id": vid, "client_photo_id": client_photo_id})
        if ja:
            return {"photos": [{"url": ja.get("url"), "ambiente": ja.get("ambiente"),
                                "legenda": ja.get("legenda"), "id": ja.get("id")}],
                    "repetida": True}

    gps = GpsCoord(lat=gps_lat, lng=gps_lng) if gps_lat is not None and gps_lng is not None else None
    saved = []
    invalid_files = 0

    for f in files:
        declared_content_type = (f.content_type or "image/jpeg").lower()
        if declared_content_type not in ALLOWED_IMG:
            invalid_files += 1
            continue
        data = await f.read()
        if not data or len(data) > MAX_TVI_PHOTO_SIZE_BYTES:
            invalid_files += 1
            continue
        detected_content_type = detect_content_type(data)
        if detected_content_type not in {"image/jpeg", "image/png", "image/webp"}:
            invalid_files += 1
            continue
        img_id = str(uuid.uuid4())
        # Rostos de moradores/vizinhos borrados (LGPD); GPS/data da foto preservados.
        extra_img = None
        if borrar_rostos and detected_content_type in ("image/jpeg", "image/png"):
            from services import rosto as ROSTO
            fmt = "PNG" if detected_content_type == "image/png" else "JPEG"
            borrada, n_rostos = await asyncio.to_thread(ROSTO.borrar_rostos, data, fmt)
            if n_rostos:
                original_id = str(uuid.uuid4())
                await image_store.salvar_imagem(
                    db, uid, data, detected_content_type,
                    normalize_filename(f.filename, fallback="foto"), image_id=original_id,
                    extra={"is_original_rostos": True})
                data = borrada
                extra_img = {"rostos_borrados": n_rostos, "original_id": original_id}
        await image_store.salvar_imagem(
            db, uid, data, detected_content_type,
            normalize_filename(f.filename, fallback="foto"), image_id=img_id,
            **({"extra": extra_img} if extra_img else {}),
        )
        url = f"/api/upload/image/{img_id}"
        photo = VistoriaPhoto(
            vistoria_id=vid, url=url, ambiente=ambiente,
            legenda=legenda, gps=gps,
            timestamp=timestamp or datetime.utcnow().isoformat(),
        )
        foto_doc = photo.model_dump()
        if client_photo_id:
            foto_doc["client_photo_id"] = client_photo_id
        await db.vistoria_photos.insert_one(foto_doc)
        saved.append({"url": url, "ambiente": ambiente, "legenda": legenda, "id": photo.id})

    if not saved:
        if invalid_files:
            raise HTTPException(status_code=400, detail="Nenhum arquivo de imagem válido enviado")
        raise HTTPException(status_code=400, detail="Nenhum arquivo enviado")

    return {"photos": saved}


@router.get("/tvi/vistoria/{vid}/evidencias")
async def linha_do_tempo_evidencias(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Linha do tempo SOMENTE LEITURA da vistoria: registro, fotos (data/hora + GPS),
    assinaturas (SHA-256 da imagem) e compartilhamentos. Não altera nada."""
    from services.evidencias import eventos_tvi
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    fotos = await db.vistoria_photos.find({"vistoria_id": vid}).to_list(500)
    assin = await db.vistoria_signatures.find({"vistoria_id": vid}).to_list(100)
    comp = await db.vistoria_shares.find({"vistoria_id": vid}).to_list(200)
    return {"eventos": eventos_tvi(doc, fotos, assin, comp)}


@router.get("/tvi/vistoria/{vid}/photos", response_model=List[VistoriaPhoto])
async def list_photos(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    photos = await db.vistoria_photos.find({"vistoria_id": vid}).to_list(500)
    return [VistoriaPhoto(**serialize_doc(p)) for p in photos]


# ── Assinatura ──────────────────────────────────────────────────────────────
@router.post("/tvi/vistoria/{vid}/signature", response_model=VistoriaSignature, status_code=201)
async def save_signature(
    vid: str,
    data: SignatureRequest,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    if data.client_id:
        ja = await db.vistoria_signatures.find_one(
            {"vistoria_id": vid, "client_id": data.client_id})
        if ja:
            return VistoriaSignature(**serialize_doc(ja))
    sig = VistoriaSignature(
        vistoria_id=vid,
        data_b64=data.data_b64,
        signatario=data.signatario,
        cargo=data.cargo,
    )
    sig_doc = sig.model_dump()
    if data.client_id:
        sig_doc["client_id"] = data.client_id
    await db.vistoria_signatures.insert_one(sig_doc)
    return sig


@router.get("/tvi/vistoria/{vid}/signatures", response_model=List[VistoriaSignature])
async def list_signatures(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    sigs = await db.vistoria_signatures.find({"vistoria_id": vid}).to_list(50)
    return [VistoriaSignature(**serialize_doc(s)) for s in sigs]


# ── Compartilhamento ────────────────────────────────────────────────────────
@router.post("/tvi/vistoria/{vid}/share", response_model=VistoriaShare, status_code=201)
async def share_vistoria(
    vid: str,
    data: VistoriaShareBase,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    if data.canal not in ("email", "whatsapp"):
        raise HTTPException(status_code=400, detail="Canal deve ser 'email' ou 'whatsapp'")
    share = VistoriaShare(**data.model_dump())
    await db.vistoria_shares.insert_one(share.model_dump())
    logger.info("TVI %s compartilhada via %s para %s", vid, data.canal, data.destinatario)
    return share


# ── Helpers internos ────────────────────────────────────────────────────────
async def _load_vistoria_full(vid: str, uid: str, db):
    """Carrega vistoria + fotos + assinaturas + user + model_nome."""
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    vistoria = serialize_doc(doc)

    photos_cursor = db.vistoria_photos.find({"vistoria_id": vid})
    photos = [serialize_doc(p) for p in await photos_cursor.to_list(500)]

    sigs_cursor = db.vistoria_signatures.find({"vistoria_id": vid})
    signatures = [serialize_doc(s) for s in await sigs_cursor.to_list(50)]

    user_doc = await db.users.find_one({"id": uid})
    user = serialize_doc(user_doc) if user_doc else {"name": "", "company": ""}

    model_nome = ""
    campos_especificos: list = []
    if vistoria.get("model_id"):
        mdl = await db.vistoria_models.find_one({"id": vistoria["model_id"]})
        if mdl:
            model_nome = mdl.get("nome", "")
            campos_especificos = mdl.get("campos_especificos") or []

    return vistoria, user, photos, signatures, model_nome, campos_especificos


async def _resolve_photos_bytes(db, photos: list) -> list:
    """Converte url /api/upload/image/{id} em data-URI (PDF) + anexa _bytes (DOCX)."""
    out = []
    for p in (photos or []):
        p2 = dict(p) if isinstance(p, dict) else {}
        url = p2.get("url") or ""
        img_id = url.rsplit("/", 1)[-1] if "/upload/image/" in url else None
        if img_id:
            img = await image_store.find_one(db, {"id": img_id})
            if img and img.get("data_b64"):
                ct = img.get("content_type", "image/jpeg")
                p2["url"] = f"data:{ct};base64,{img['data_b64']}"
                try:
                    p2["_bytes"] = base64.b64decode(img["data_b64"])
                except Exception:
                    pass
        out.append(p2)
    return out


# ── Relatório (gera/persiste o texto — fonte única p/ preview e PDF) ────────
@router.post("/tvi/vistoria/{vid}/relatorio")
async def gerar_relatorio_endpoint(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    vistoria = serialize_doc(doc)
    if not vistoria.get("averbacao"):
        raise HTTPException(status_code=400, detail="Vistoria sem dados de averbação")
    texto = gerar_relatorio_averbacao(vistoria)
    await db.vistorias.update_one(
        {"id": vid}, {"$set": {"relatorio_gerado": texto, "updated_at": datetime.utcnow()}}
    )
    return {"relatorio": texto}


# ── Memorial de Vistoria (caracterização p/ importar no PTAM) ───────────────
@router.post("/tvi/vistoria/{vid}/memorial")
async def gerar_memorial_endpoint(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    from services.vistoria_memorial import gerar_memorial_vistoria
    memorial = gerar_memorial_vistoria(serialize_doc(doc))
    await db.vistorias.update_one(
        {"id": vid}, {"$set": {"memorial_vistoria": memorial, "updated_at": datetime.utcnow()}}
    )
    return {"memorial_vistoria": memorial}


# ── Export PDF ──────────────────────────────────────────────────────────────
@router.post("/tvi/vistoria/{vid}/export/pdf")
async def export_pdf(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Gera e retorna o TVI em PDF (application/pdf) — binário puro, sem JSON."""
    vistoria, user, photos, signatures, model_nome, campos_esp = await _load_vistoria_full(vid, uid, db)
    if vistoria.get("averbacao"):
        photos_av = await _resolve_photos_bytes(db, photos)
        pdf_bytes = generate_averbacao_pdf(vistoria, user, photos_av, signatures)
    else:
        pdf_bytes = generate_tvi_pdf(vistoria, user, photos, signatures, model_nome, campos_esp)

    # Validação de integridade
    if not pdf_bytes or len(pdf_bytes) < 100 or not pdf_bytes.startswith(b"%PDF-"):
        logger.error("TVI %s: PDF gerado inválido — tamanho=%d bytes, header=%r", vid, len(pdf_bytes) if pdf_bytes else 0, pdf_bytes[:8] if pdf_bytes else b"")
        raise HTTPException(status_code=500, detail="Falha ao gerar PDF: arquivo inválido")

    numero = vistoria.get("numero_tvi") or vid
    filename = f"TVI_{numero.replace('/', '_').replace('-', '_')}.pdf"
    logger.info("TVI %s: PDF gerado com sucesso — %d bytes — arquivo: %s", vid, len(pdf_bytes), filename)

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Length": str(len(pdf_bytes)),
            "Content-Transfer-Encoding": "binary",
            "Cache-Control": "no-store",
        },
    )


# ── Export DOCX ─────────────────────────────────────────────────────────────
@router.post("/tvi/vistoria/{vid}/export/docx")
async def export_docx(
    vid: str,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Gera e retorna o TVI em DOCX (Word) — binário puro, sem JSON."""
    vistoria, user, photos, signatures, model_nome, campos_esp = await _load_vistoria_full(vid, uid, db)
    if vistoria.get("averbacao"):
        photos_av = await _resolve_photos_bytes(db, photos)
        docx_bytes = generate_averbacao_docx(vistoria, user, photos_av, signatures)
    else:
        docx_bytes = generate_tvi_docx(vistoria, user, photos, signatures, model_nome, campos_esp)

    # Validação de integridade
    if not docx_bytes or len(docx_bytes) == 0:
        logger.error("TVI %s: DOCX gerado inválido — tamanho=%d bytes", vid, len(docx_bytes) if docx_bytes else 0)
        raise HTTPException(status_code=500, detail="Falha ao gerar DOCX: arquivo inválido")

    numero = vistoria.get("numero_tvi") or vid
    filename = f"TVI_{numero.replace('/', '_').replace('-', '_')}.docx"
    logger.info("TVI %s: DOCX gerado com sucesso — %d bytes — arquivo: %s", vid, len(docx_bytes), filename)

    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Length": str(len(docx_bytes)),
            "Content-Transfer-Encoding": "binary",
            "Cache-Control": "no-store",
        },
    )


# ── Share Email ─────────────────────────────────────────────────────────────
@router.post("/tvi/vistoria/{vid}/share/email")
async def share_email(
    vid: str,
    data: ShareEmailRequest,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Gera o TVI em PDF e envia por e-mail ao destinatário informado."""
    vistoria, user, photos, signatures, model_nome, campos_esp = await _load_vistoria_full(vid, uid, db)
    pdf_bytes = generate_tvi_pdf(vistoria, user, photos, signatures, model_nome, campos_esp)
    numero = vistoria.get("numero_tvi") or vid
    endereco = vistoria.get("imovel_endereco") or ""

    await enviar_tvi_email(
        to_email=data.destinatario,
        numero=numero,
        endereco=endereco,
        pdf_bytes=pdf_bytes,
        nome_dest=data.nome_dest or "",
        download_url=data.download_url or "",
    )

    share = VistoriaShare(
        vistoria_id=vid,
        canal="email",
        destinatario=data.destinatario,
        mensagem=f"PDF TVI {numero} enviado por e-mail",
    )
    await db.vistoria_shares.insert_one(share.model_dump())
    logger.info("TVI %s enviada por email para %s", numero, data.destinatario)
    return {"ok": True, "mensagem": f"E-mail enviado para {data.destinatario}"}


# ── Share WhatsApp ──────────────────────────────────────────────────────────
@router.post("/tvi/vistoria/{vid}/share/whatsapp")
async def share_whatsapp(
    vid: str,
    data: ShareWhatsAppRequest,
    uid: str = Depends(get_active_subscriber),
    db=Depends(get_db),
):
    """Retorna link WhatsApp (wa.me) com mensagem pré-formatada do TVI."""
    doc = await db.vistorias.find_one({"id": vid, "user_id": uid})
    if not doc:
        raise HTTPException(status_code=404, detail="Vistoria não encontrada")
    vistoria = serialize_doc(doc)
    numero = vistoria.get("numero_tvi") or vid
    endereco = vistoria.get("imovel_endereco") or ""

    link = gerar_link_whatsapp(
        numero=numero,
        endereco=endereco,
        download_url=data.download_url or "",
        telefone=data.telefone or "",
    )

    share = VistoriaShare(
        vistoria_id=vid,
        canal="whatsapp",
        destinatario=data.telefone or "link_generico",
        mensagem=link,
    )
    await db.vistoria_shares.insert_one(share.model_dump())
    logger.info("TVI %s link WhatsApp gerado", numero)
    return {"ok": True, "link": link, "numero": numero, "endereco": endereco}
