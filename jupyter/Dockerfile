# ============================================================================
# JupyterLab + PyTorch (CPU) + librerías de análisis
# ----------------------------------------------------------------------------
# Se usa una imagen personalizada para fijar versiones y evitar descargar
# CUDA (no se necesita GPU en este laboratorio).
# ============================================================================

FROM python:3.11-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PIP_NO_CACHE_DIR=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# curl se usa para depurar desde dentro del contenedor.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Librerías del notebook. torch/torchvision se instalan desde el índice CPU
# oficial para no descargar las ruedas con CUDA (mucho más grandes).
RUN pip install --upgrade pip \
    && pip install \
        jupyterlab==4.2.5 \
        numpy==1.26.4 \
        pandas==2.2.3 \
        matplotlib==3.9.2 \
        psutil==6.0.0 \
        requests==2.32.3 \
    && pip install \
        torch==2.4.1 \
        torchvision==0.19.1 \
        --index-url https://download.pytorch.org/whl/cpu

WORKDIR /workspace

EXPOSE 8888

# El token se toma de la variable de entorno JUPYTER_TOKEN. La sintaxis ${...}
# se expande en tiempo de ejecución porque el CMD usa "bash -lc".
CMD ["bash", "-lc", "jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root --ServerApp.token=${JUPYTER_TOKEN:-stress-token} --ServerApp.password= --ServerApp.root_dir=/workspace"]
