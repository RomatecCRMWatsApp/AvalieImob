"""WhatsApp oficial da Romatec via ponte do CRM: HMAC, escolha do provedor, despacho."""
import asyncio
import base64
import hashlib
import hmac
import json

import httpx
import pytest

from services import integracoes_util as IU
from services import whatsapp_envio as WE
from services import whatsapp_oficial as WO
from tests.fake_mongo import FakeDB

SEG = "segredo-de-teste"
DONO = "admin@romatecavalieimob.com.br"


def run(c):
    return asyncio.run(c)


@pytest.fixture
def ponte(monkeypatch):
    monkeypatch.setenv("WHATSAPP_VIA_PONTE", "1")
    monkeypatch.setenv("ROMATEC_CRM_INTEGRACAO_SECRET", SEG)
    monkeypatch.delenv("ZAPI_INSTANCE_ID", raising=False)
    monkeypatch.delenv("ZAPI_TOKEN", raising=False)


class _MockClient:
    """Substitui httpx.AsyncClient: grava a requisição e devolve a resposta configurada."""
    chamadas = []
    resposta = (200, {"ok": True, "via": "midia", "waId": "wamid.X"})

    def __init__(self, *a, **k):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def post(self, url, content=None, headers=None, json=None):
        _MockClient.chamadas.append({"url": url, "content": content, "headers": headers})
        st, body = _MockClient.resposta
        return httpx.Response(st, json=body, request=httpx.Request("POST", url))

    async def get(self, url, headers=None):
        _MockClient.chamadas.append({"url": url, "headers": headers})
        st, body = _MockClient.resposta
        return httpx.Response(st, json=body, request=httpx.Request("GET", url))


@pytest.fixture
def mock_http(monkeypatch):
    _MockClient.chamadas = []
    _MockClient.resposta = (200, {"ok": True, "via": "midia", "waId": "wamid.X"})
    monkeypatch.setattr(WO.httpx, "AsyncClient", _MockClient)
    return _MockClient


def _db(email, integ=None):
    db = FakeDB()
    run(db.users.insert_one({"id": "u1", "email": email}))
    if integ:
        run(db.integracoes.insert_one({"user_id": "u1", **integ}))
    return db


def test_hmac(ponte):
    corpo = '{"telefone":"99991112222"}'
    h = WO._cabecalhos(corpo, ts="1700000000")
    esperado = hmac.new(SEG.encode(), f"1700000000.{corpo}".encode(), hashlib.sha256).hexdigest()
    assert h["X-Romatec-Signature"] == esperado
    assert h["X-Romatec-Origem"] == "avalieimob" and h["X-Romatec-Timestamp"] == "1700000000"


def test_assinante_com_zapi_propria_fica_na_zapi(ponte):
    db = _db("cliente@x.com", {"zapi_instance_id": "i", "zapi_token": "t"})
    cfg = run(IU.carregar_integracoes(db, "u1"))
    assert WE.provedor(cfg) == "zapi"


def test_dono_com_zapi_propria_usa_oficial(ponte):
    db = _db(DONO, {"zapi_instance_id": "i", "zapi_token": "t"})
    cfg = run(IU.carregar_integracoes(db, "u1"))
    assert WE.eh_oficial(cfg)


def test_dono_com_zapi_propria_prospeccao_fica_na_zapi(ponte):
    db = _db(DONO, {"zapi_instance_id": "i", "zapi_token": "t"})
    cfg = run(IU.carregar_integracoes(db, "u1", permitir_oficial=False))
    assert WE.provedor(cfg) == "zapi" and cfg["zapi_instance_id"] == "i"


def test_assinante_comum_nunca_usa_oficial(ponte):
    db = _db("cliente@x.com")
    cfg = run(IU.carregar_integracoes(db, "u1"))
    assert not WE.eh_oficial(cfg)


def test_dono_sem_integracao_vai_pela_ponte(ponte):
    db = _db(DONO)
    cfg = run(IU.carregar_integracoes(db, "u1"))
    assert WE.eh_oficial(cfg)


def test_ponte_desligada_mantem_comportamento(monkeypatch):
    monkeypatch.delenv("WHATSAPP_VIA_PONTE", raising=False)
    monkeypatch.setenv("ROMATEC_CRM_INTEGRACAO_SECRET", SEG)
    monkeypatch.setenv("ZAPI_INSTANCE_ID", "glob")
    monkeypatch.setenv("ZAPI_TOKEN", "tok")
    db = _db(DONO)
    cfg = run(IU.carregar_integracoes(db, "u1"))
    assert WE.provedor(cfg) == "zapi" and cfg["zapi_instance_id"] == "glob"


def test_prospeccao_continua_na_zapi(ponte, monkeypatch):
    monkeypatch.setenv("ZAPI_INSTANCE_ID", "glob")
    monkeypatch.setenv("ZAPI_TOKEN", "tok")
    db = _db(DONO)
    cfg = run(IU.carregar_integracoes(db, "u1", permitir_oficial=False))
    assert WE.provedor(cfg) == "zapi"


def test_despacho_oficial_manda_pdf_com_referencia(ponte, mock_http):
    cfg = {"whatsapp_provider": WE.PROVEDOR_OFICIAL}
    pdf = b"%PDF-1.4 teste"
    r = run(WE.enviar_pdf(cfg, "(99) 99111-2222", pdf, "PTAM-2026-0012.pdf", "Seu laudo",
                          referencia="PTAM-2026-0012"))
    assert r["provider"] == WE.PROVEDOR_OFICIAL and r["waId"] == "wamid.X"
    ch = mock_http.chamadas[0]
    assert ch["url"].endswith("/api/integracoes/whatsapp-oficial/enviar")
    corpo = json.loads(ch["content"])
    assert corpo["tipo"] == "documento" and corpo["referencia"] == "PTAM-2026-0012"
    assert corpo["telefone"] == "99991112222"
    assert base64.b64decode(corpo["arquivoBase64"]) == pdf
    # a assinatura bate com o corpo bruto enviado
    ts = ch["headers"]["X-Romatec-Timestamp"]
    esperado = hmac.new(SEG.encode(), f"{ts}.{ch['content'].decode()}".encode(), hashlib.sha256).hexdigest()
    assert ch["headers"]["X-Romatec-Signature"] == esperado


def test_pendente_gera_aviso(ponte, mock_http):
    mock_http.resposta = (200, {"ok": True, "via": "pendente", "waId": "w"})
    r = run(WE.enviar_pdf({"whatsapp_provider": WE.PROVEDOR_OFICIAL}, "99991112222", b"%PDF", "a.pdf"))
    assert r["aviso"] == WO.AVISO_PENDENTE


def test_erro_502_legivel_e_nao_chama_zapi(ponte, mock_http, monkeypatch):
    mock_http.resposta = (502, {"ok": False, "erro": "número sem WhatsApp"})
    chamou = []
    from services import zapi_service
    monkeypatch.setattr(zapi_service, "send_document_pdf", lambda **k: chamou.append(k))
    monkeypatch.setattr(zapi_service, "send_text", lambda **k: chamou.append(k))
    with pytest.raises(WO.PonteErro) as e:
        run(WE.enviar_pdf({"whatsapp_provider": WE.PROVEDOR_OFICIAL, "zapi_instance_id": "i",
                           "zapi_token": "t"}, "99991112222", b"%PDF", "a.pdf"))
    assert "Meta" in str(e.value) and "sem WhatsApp" in str(e.value)
    assert chamou == []


def test_401_nao_vaza_detalhe(ponte, mock_http):
    mock_http.resposta = (401, {"ok": False, "erro": "assinatura invalida seg=abc"})
    with pytest.raises(WO.PonteErro) as e:
        run(WE.enviar_texto({"whatsapp_provider": WE.PROVEDOR_OFICIAL}, "99991112222", "oi"))
    assert "seg=abc" not in str(e.value)


def test_midia_grande_vira_link(ponte, mock_http):
    grande = b"0" * (WO.LIMITE_MIDIA_BYTES + 1)
    run(WE.enviar_pdf({"whatsapp_provider": WE.PROVEDOR_OFICIAL}, "99991112222", grande, "a.pdf",
                      legenda="Laudo", link_publico="https://x/laudo/t"))
    corpo = json.loads(mock_http.chamadas[0]["content"])
    assert corpo["tipo"] == "texto" and "https://x/laudo/t" in corpo["texto"]


def test_historico_assina_caminho(ponte, mock_http):
    mock_http.resposta = (200, {"ok": True, "mensagens": [{"id": "1", "direcao": "out"}]})
    msgs = run(WO.mensagens(desde="2026-11-01"))
    assert msgs[0]["id"] == "1"
    ch = mock_http.chamadas[0]
    caminho = "/api/integracoes/whatsapp-oficial/mensagens?desde=2026-11-01"
    ts = ch["headers"]["X-Romatec-Timestamp"]
    assert ch["headers"]["X-Romatec-Signature"] == hmac.new(
        SEG.encode(), f"{ts}.{caminho}".encode(), hashlib.sha256).hexdigest()


def test_erro_meta_traduz_janela_24h():
    from services import whatsapp_oficial as WO
    e = WO._erro(502, {"ok": False, "erro": {"message": "Re-engagement message", "code": 131047}})
    assert "24 h" in str(e) and "131047" in str(e)


def test_erro_meta_sem_motivo_mantem_base():
    from services import whatsapp_oficial as WO
    assert str(WO._erro(502, {"ok": False})) == "O WhatsApp (Meta) recusou a mensagem"
    assert "segredo" in str(WO._erro(401, {"erro": "assinatura inválida"}))
