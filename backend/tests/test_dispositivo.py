import asyncio
import os

from services import dispositivo as DISP


def test_hash_estavel_e_nao_guarda_cru():
    h1 = DISP.hash_dispositivo("abc123def456ghi7")
    h2 = DISP.hash_dispositivo("abc123def456ghi7")
    assert h1 == h2 and len(h1) == 32
    assert "abc123" not in h1


def test_valor_invalido_vira_none():
    assert DISP.hash_dispositivo("") is None
    assert DISP.hash_dispositivo("<script>") is None
    assert DISP.hash_dispositivo("x" * 200) is None


def test_nunca_existe_modo_bloquear(monkeypatch):
    monkeypatch.setenv("TRIAL_DISPOSITIVO_MODO", "bloquear")
    assert DISP.modo_trial() == "avisar"
    monkeypatch.setenv("TRIAL_DISPOSITIVO_MODO", "desligado")
    assert DISP.modo_trial() == "desligado"


def test_folha_de_autoria_usa_identificador_estimado():
    from services.assinatura_cliente_carimbo import _folha_autoria  # noqa
    import fitz
    pdf = _folha_autoria([{"nome": "Fulano", "role": "contratante", "assinado_em": "2026-11-30",
                               "ip": "1.2.3.4", "dispositivo_id": "a1b2c3d4e5f6a7b8", "traco_png": b""}])
    texto = "".join(p.get_text() for p in fitz.open(stream=pdf, filetype="pdf"))
    assert "Identificador do aparelho (estimado): a1b2c3d4e5f6" in texto
    assert "impressão digital" not in texto.lower()
