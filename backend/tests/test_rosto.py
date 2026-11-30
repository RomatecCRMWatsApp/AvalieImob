# Testes do motor facial (services/rosto.py). Pulam se uniface/opencv não estiverem
# instalados (ex.: máquina sem as dependências) — no Docker de produção estão.
import base64
import io

import pytest

pytest.importorskip("uniface")
cv2 = pytest.importorskip("cv2")
skdata = pytest.importorskip("skimage.data")

from services import rosto as R  # noqa: E402

if not R.disponivel():
    pytest.skip("modelos faciais indisponíveis (sem rede para baixar)", allow_module_level=True)


def _jpg(arr_bgr):
    ok, buf = cv2.imencode(".jpg", arr_bgr)
    return buf.tobytes()


def _astronauta():
    return cv2.cvtColor(skdata.astronaut(), cv2.COLOR_RGB2BGR)


def test_mesma_pessoa_confere_e_pessoa_diferente_nao():
    a = _jpg(_astronauta())
    b = _jpg(cv2.resize(_astronauta(), (220, 220)))     # "foto do documento" menor
    c = _jpg(cv2.cvtColor(skdata.camera(), cv2.COLOR_GRAY2BGR))
    assert R.comparar(a, b)["resultado"] == "confere"
    r = R.comparar(a, c)
    assert r["resultado"] == "nao_confere"
    assert "embedding" not in r and "vetor" not in r      # nunca devolve o vetor do rosto


def test_borrar_preserva_gps_data_e_corrige_orientacao():
    from PIL import Image
    im = Image.fromarray(skdata.astronaut()).rotate(90, expand=True)
    ex = Image.Exif()
    ex[0x0112] = 8
    ex[0x9003] = "2026:11:30 10:00:00"
    ex[0x8825] = {1: "S", 2: (4.0, 56.0, 15.0), 3: "W", 4: (47.0, 27.0, 59.0)}
    buf = io.BytesIO()
    im.save(buf, "JPEG", exif=ex.tobytes())
    out, n = R.borrar_rostos(buf.getvalue())
    assert n == 1
    e = Image.open(io.BytesIO(out)).getexif()
    assert e.get(0x0112) == 1 and e.get(0x9003) == "2026:11:30 10:00:00"
    assert dict(e.get_ifd(0x8825)).get(1) == "S"


def test_sem_rosto_devolve_original_intacta():
    import numpy as np
    raw = _jpg(np.full((300, 400, 3), 200, dtype=np.uint8))
    out, n = R.borrar_rostos(raw)
    assert n == 0 and out == raw


def test_payload_sem_consentimento_nao_compara():
    a = "data:image/jpeg;base64," + base64.b64encode(_jpg(_astronauta())).decode()
    assert R.verificar_payload({"selfie_base64": a, "documento_base64": a}) is None
    r = R.verificar_payload({"consentimento_biometrico": True, "selfie_base64": a, "documento_base64": a})
    assert r["resultado"] == "confere" and len(r["selfie_sha256"]) == 64
    assert "Verificação facial (estimada)" in R.linha_autoria(r)


def test_folha_de_autoria_mostra_verificacao_facial():
    import fitz
    from services.assinatura_cliente_carimbo import _folha_autoria
    v = {"resultado": "confere", "rotulo": R.ROTULO["confere"], "similaridade": 0.81, "vida": "real"}
    pdf = _folha_autoria([{"nome": "Fulano", "role": "contratante", "assinado_em": "2026-11-30",
                           "verificacao_facial": v, "traco_png": b""}])
    texto = "".join(p.get_text() for p in fitz.open(stream=pdf, filetype="pdf"))
    assert "rosto confere com o documento" in texto and "81%" in texto
