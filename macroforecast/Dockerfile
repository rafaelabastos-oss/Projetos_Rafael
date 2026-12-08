# API do MacroForecast. Imagem enxuta: só o núcleo e a API (sem Streamlit, sem testes).
#   docker build -t macroforecast-api .
#   docker run -p 8080:8080 -e MF_PRICE_PROVIDER=yfinance macroforecast-api
# Em produção: MF_PRICE_PROVIDER=brapi, BRAPI_TOKEN e MF_INTEGRITY_MODE=play com a conta de
# serviço montada como segredo (GOOGLE_APPLICATION_CREDENTIALS). Nunca copie segredos para a imagem.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MF_DOCS=0 \
    PORT=8080

WORKDIR /app
COPY pyproject.toml README.md ./
COPY macroforecast_core ./macroforecast_core
COPY api ./api
RUN pip install ".[api,yfinance,integrity]" \
    && useradd --create-home --uid 10001 app

USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/v1/health' % os.environ.get('PORT','8080'), timeout=4)"

# Um processo por contêiner: o limite de pedidos fica em memória (escale por instâncias).
CMD ["sh", "-c", "exec uvicorn api.asgi:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
