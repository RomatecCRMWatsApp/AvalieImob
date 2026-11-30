# @module services.rosto — análise facial com UniFace (MIT) + modelos ONNX livres.
#
# Modelos usados (baixados no build do Docker, conferidos por SHA-256 pelo uniface):
#   - Detecção:   RetinaFace MobileNet 0.25 (yakhyo/retinaface-pytorch, MIT)
#   - Comparação: MobileFace MobileNetV2 (yakhyo/face-recognition, MIT)
#   - Prova de vida: MiniFASNet V2 (minivision Silent-Face-Anti-Spoofing, Apache-2.0)
# NÃO usar ArcFace/SCRFD/AgeGender (pesos InsightFace: só pesquisa, sem uso comercial)
# nem idade/gênero/emoção (sem uso no produto e com risco de discriminação).
#
# REGRAS DO DONO (30/11/2026):
#   - O resultado é EVIDÊNCIA e ALERTA. Nunca bloqueia assinatura, cadastro ou login sozinho.
#   - Rosto é dado SENSÍVEL (LGPD art. 11): a comparação só roda com consentimento
#     específico; não guardamos o vetor do rosto (embedding), só o resultado.
#
# Tudo é opcional: se as bibliotecas não estiverem instaladas, `disponivel()` é False
# e as funções devolvem resultado neutro sem levantar erro.
import io
import logging
import os
import threading
from typing import Optional

logger = logging.getLogger(__name__)

# Limiares da similaridade de cosseno (MobileFace MNetV2). Mesma pessoa em foto boa
# fica > 0,6; foto de documento (pequena, antiga, impressa) cai bem — por isso há
# a faixa "inconclusiva" em vez de um corte único.
LIMIAR_CONFERE = 0.45
LIMIAR_NAO_CONFERE = 0.30

_lock = threading.Lock()
_modelos = {}
_erro_import: Optional[str] = None


def _carregar():
    """Carrega os 3 modelos uma vez por processo (lazy, thread-safe)."""
    global _erro_import
    if _modelos:
        return _modelos
    with _lock:
        if _modelos:
            return _modelos
        try:
            if not os.environ.get("UNIFACE_CACHE_DIR"):
                os.environ["UNIFACE_CACHE_DIR"] = os.path.join(
                    os.path.dirname(os.path.dirname(__file__)), "models", "uniface")
            from uniface.constants import MiniFASNetWeights, MobileFaceWeights, RetinaFaceWeights
            from uniface.detection import RetinaFace
            from uniface.recognition import MobileFace
            from uniface.spoofing import MiniFASNet
            _modelos["det"] = RetinaFace(model_name=RetinaFaceWeights.MNET_025)
            _modelos["rec"] = MobileFace(model_name=MobileFaceWeights.MNET_V2)
            _modelos["spoof"] = MiniFASNet(model_name=MiniFASNetWeights.V2)
        except Exception as e:  # noqa: BLE001
            _erro_import = f"{type(e).__name__}: {e}"
            logger.warning("rosto: análise facial indisponível (%s)", _erro_import)
            _modelos.clear()
        return _modelos


def disponivel() -> bool:
    return bool(_carregar())


def _decode(raw: bytes):
    import cv2
    import numpy as np
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Imagem ilegível")
    return img


def _rostos(img, minimo: float = 0.6):
    m = _carregar()
    if not m:
        return []
    faces = m["det"].detect(img) or []
    return [f for f in faces if float(getattr(f, "confidence", 0) or 0) >= minimo]


def _maior(faces):
    def area(f):
        b = f.bbox
        return float((b[2] - b[0]) * (b[3] - b[1]))
    return max(faces, key=area) if faces else None


# ── 1) Borrar rostos (fotos do imóvel / vistoria) ────────────────────────────
def borrar_rostos(raw: bytes, formato: str = "JPEG") -> tuple:
    """Detecta e borra (pixela) todos os rostos. Devolve (bytes, n_rostos).
    Preserva os metadados EXIF (GPS e data/hora da foto, usados no laudo) e corrige
    a orientação (foto de celular deitada). Sem rosto, sem modelo ou em erro →
    devolve a imagem ORIGINAL, intacta, e 0."""
    try:
        if not disponivel():
            return raw, 0
        import numpy as np
        from PIL import Image, ImageOps
        im = Image.open(io.BytesIO(raw))
        exif = im.getexif()
        im = ImageOps.exif_transpose(im).convert("RGB")      # pixels "em pé"
        img = np.ascontiguousarray(np.array(im)[:, :, ::-1])  # RGB → BGR (OpenCV)
        faces = _rostos(img, minimo=0.5)
        if not faces:
            return raw, 0
        from uniface.privacy import BlurFace
        h, w = img.shape[:2]
        caixas = []
        for f in faces:                      # margem de 15% p/ cobrir cabelo/orelhas
            x1, y1, x2, y2 = [float(v) for v in f.bbox]
            mx, my = (x2 - x1) * 0.15, (y2 - y1) * 0.15
            caixas.append([max(0, x1 - mx), max(0, y1 - my), min(w, x2 + mx), min(h, y2 + my)])
        out = BlurFace(method="pixelate", pixel_blocks=6).blur_regions(img, caixas)
        res = Image.fromarray(np.ascontiguousarray(out[:, :, ::-1]))
        if exif:
            exif[0x0112] = 1                 # já giramos os pixels → orientação "normal"
        buf = io.BytesIO()
        if str(formato).upper() == "PNG":
            res.save(buf, "PNG", exif=exif.tobytes() if exif else b"")
        else:
            res.save(buf, "JPEG", quality=88, exif=exif.tobytes() if exif else b"")
        return buf.getvalue(), len(faces)
    except Exception as e:  # noqa: BLE001
        logger.warning("rosto: falha ao borrar rostos: %s", e)
        return raw, 0


# ── 2/3) Comparar selfie × documento (+ prova de vida) ───────────────────────
def _classificar(sim: Optional[float]) -> str:
    if sim is None:
        return "sem_rosto"
    if sim >= LIMIAR_CONFERE:
        return "confere"
    if sim < LIMIAR_NAO_CONFERE:
        return "nao_confere"
    return "inconclusivo"


ROTULO = {
    "confere": "rosto confere com o documento",
    "inconclusivo": "comparação inconclusiva",
    "nao_confere": "rosto não confere com o documento",
    "sem_rosto": "rosto não localizado em uma das imagens",
    "indisponivel": "verificação facial indisponível",
}


def comparar(selfie: bytes, documento: bytes, prova_de_vida: bool = True) -> dict:
    """Compara o rosto da selfie com o rosto da foto do documento (CNH/RG/cartão).
    Devolve {resultado, rotulo, similaridade, vida, vida_confianca, rostos_selfie,
    rostos_documento}. NUNCA devolve o vetor do rosto."""
    base = {"resultado": "indisponivel", "rotulo": ROTULO["indisponivel"], "similaridade": None,
            "vida": None, "vida_confianca": None, "rostos_selfie": 0, "rostos_documento": 0}
    try:
        if not disponivel():
            return base
        import numpy as np
        m = _modelos
        a, b = _decode(selfie), _decode(documento)
        fa, fb = _rostos(a), _rostos(b, minimo=0.5)
        base.update(rostos_selfie=len(fa), rostos_documento=len(fb))
        ra, rb = _maior(fa), _maior(fb)
        if ra is not None and prova_de_vida:
            r = m["spoof"].predict(a, ra.bbox)
            real = bool(getattr(r, "is_real", None)) if hasattr(r, "is_real") else "real" in str(r).lower()
            base["vida"] = "real" if real else "suspeita"
            base["vida_confianca"] = round(float(getattr(r, "confidence", 0) or 0), 3)
        if ra is None or rb is None:
            base.update(resultado="sem_rosto", rotulo=ROTULO["sem_rosto"])
            return base
        ea = m["rec"].get_normalized_embedding(a, ra.landmarks).ravel()
        eb = m["rec"].get_normalized_embedding(b, rb.landmarks).ravel()
        sim = float(np.dot(ea, eb))
        res = _classificar(sim)
        base.update(resultado=res, rotulo=ROTULO[res], similaridade=round(sim, 3))
        return base
    except Exception as e:  # noqa: BLE001
        logger.warning("rosto: falha na comparação: %s", e)
        return base


def linha_autoria(v: Optional[dict]) -> str:
    """Texto curto p/ a folha de autoria. Vazio se não houve verificação."""
    if not v or v.get("resultado") in (None, "indisponivel"):
        return ""
    txt = f"Verificação facial (estimada): {v.get('rotulo')}"
    if v.get("similaridade") is not None:
        txt += f" · semelhança {int(round(float(v['similaridade']) * 100))}%"
    if v.get("vida"):
        txt += f" · prova de vida: {'pessoa real' if v['vida'] == 'real' else 'suspeita de foto/tela'}"
    return txt


# ── Verificação facial nas assinaturas (selfie × documento) ──────────────────
def _b64_para_bytes(v) -> Optional[bytes]:
    import base64
    s = str(v or "")
    if not s:
        return None
    if s.startswith("data:"):
        s = s.split(",", 1)[-1]
    try:
        raw = base64.b64decode(s, validate=False)
    except Exception:  # noqa: BLE001
        return None
    return raw if 100 < len(raw) <= 8 * 1024 * 1024 else None


def verificar_payload(payload: Optional[dict]) -> Optional[dict]:
    """Lê do corpo da assinatura: `consentimento_biometrico` (True obrigatório),
    `selfie_base64` e `documento_base64`. Devolve o resultado da comparação + hashes
    SHA-256 das duas imagens (prova de qual imagem foi usada) — as IMAGENS e o vetor
    do rosto NÃO são guardados (minimização, LGPD art. 6º III). Sem consentimento
    ou sem as duas imagens → None (a assinatura segue normal, nada é bloqueado)."""
    import hashlib
    from datetime import datetime
    p = payload or {}
    if not p.get("consentimento_biometrico"):
        return None
    selfie = _b64_para_bytes(p.get("selfie_base64"))
    doc = _b64_para_bytes(p.get("documento_base64"))
    if not (selfie and doc):
        return None
    r = comparar(selfie, doc, prova_de_vida=True)
    r.update({
        "consentimento": True,
        "selfie_sha256": hashlib.sha256(selfie).hexdigest(),
        "documento_sha256": hashlib.sha256(doc).hexdigest(),
        "documento_tipo": str(p.get("documento_tipo") or "documento")[:20],
        "em": datetime.utcnow().isoformat(),
    })
    return r
