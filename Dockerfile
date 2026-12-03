# ---- Stage 1: Build React frontend ----
# Node 22+ exigido por camera-controls@3.x (dep transitiva de @react-three/drei).
FROM node:22-slim AS frontend-build

WORKDIR /app/frontend

# Install dependencies
COPY frontend/package.json frontend/yarn.lock* ./
RUN yarn install --network-timeout 300000

# Copy source and build (no REACT_APP_BACKEND_URL so it defaults to '' = same origin)
# CACHEBUST: mudar este valor invalida o cache de camada do Docker daqui pra baixo,
# forcando rebuild LIMPO do frontend (resolve bundle stale: menu/telas nao atualizavam).
ARG CACHEBUST=2026-12-03-01
RUN echo "frontend rebuild ${CACHEBUST}"
COPY frontend/ ./
RUN yarn build

# ---- Stage 2: Python backend + serve frontend ----
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    openssl \
    libssl-dev \
    tesseract-ocr \
    tesseract-ocr-por \
    pkg-config \
    libxml2-dev \
    libxmlsec1-dev \
    libxmlsec1-openssl \
    && rm -rf /var/lib/apt/lists/* \
    && update-ca-certificates

WORKDIR /app

# Install Python dependencies
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Análise facial (UniFace, MIT) + modelos ONNX baixados no BUILD (sem download em
# produção; SHA-256 conferido pelo uniface). ~12 MB. Só modelos de licença livre:
# RetinaFace MNet0.25 (MIT), MobileFace MNetV2 (MIT), MiniFASNet V2 (Apache-2.0).
ENV UNIFACE_CACHE_DIR=/app/models/uniface
RUN pip install --no-cache-dir --no-deps uniface==4.3.0 \
    && python -c "from uniface.detection import RetinaFace; from uniface.recognition import MobileFace; from uniface.spoofing import MiniFASNet; from uniface.constants import RetinaFaceWeights as R, MobileFaceWeights as M, MiniFASNetWeights as F; RetinaFace(model_name=R.MNET_025); MobileFace(model_name=M.MNET_V2); MiniFASNet(model_name=F.V2); print('modelos faciais OK')" \
    || echo "AVISO: modelos faciais não baixados no build — o servidor tenta baixar no 1º uso"

# Copy backend source
# CACHEBUST_BACKEND: o stage do backend NÃO era invalidado pelo CACHEBUST do frontend,
# então o Railway servia o código Python em CACHE (backend antigo com badge novo). Bumpar
# este valor força a RE-CÓPIA do backend a cada release que muda código Python.
ARG CACHEBUST_BACKEND=2026-12-03-01
RUN echo "backend rebuild ${CACHEBUST_BACKEND}"
COPY backend/ ./backend/

# Copy frontend build from stage 1
COPY --from=frontend-build /app/frontend/build ./frontend/build

# Railway injects PORT; default to 8000 for local testing
ENV PORT=8000

EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD python -c "import os, sys, urllib.request; port=os.getenv('PORT','8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/api/', timeout=3); sys.exit(0)"

WORKDIR /app/backend
CMD ["python", "run_server.py"]
