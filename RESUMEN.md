# RESUMEN DEL MINI-PROYECTO: SERVIDOR DE APLICACIONES BAJO ESTRÉS

**Curso:** Sistemas Operativos  
**Universidad:** Universidad del Valle, Sede Tuluá  
**Profesor:** Julian Enrique Castro Segura  
**Periodo:** 2026-2  
**Fecha:** 15 de diciembre de 2026  
**Repositorio:** `C:\Users\ortiz\Desktop\2026-2\SISTEMAS OPERATIVOS\proyecto-so`

---

## 1. DESCRIPCIÓN GENERAL

Laboratorio de Sistemas Operativos en Linux + Docker con 4 contenedores que comparten recursos del anfitrión para observar contención de CPU, RAM, disco y bloqueos de PostgreSQL.

## 2. SERVICIOS Y CONTENEDORES

| Contenedor | Imagen | Puerto | Función |
|------------|--------|--------|---------|
| `postgres` | postgres:16 | 5432 | Base de datos con 50.000 clientes, 5.000 productos, 500.000 pedidos y 1.000.000 de líneas. `max_connections=200` y `pg_stat_statements` activo. |
| `pgadmin` | dpage/pgadmin4:latest | 5050 | Administración visual de PostgreSQL. |
| `jupyter` | stress-jupyter:latest | 8888 | JupyterLab con PyTorch CPU, torchvision, numpy, pandas, matplotlib y psutil. |
| `stress-app` | stress-app:latest | 3001 | Next.js 14 (App Router + TypeScript) con dashboard y 4 generadores de carga. |

**URLs de acceso:**
- Dashboard de estrés: `http://localhost:3001`
- JupyterLab: `http://localhost:8888` (token: `stress-token`)
- pgAdmin: `http://localhost:5050` (usuario: `admin@stress.local`, clave: `admin123`)

**Red Docker:** `stress-net` (bridge)  
**Nombres de contenedor fijos:** `postgres`, `pgadmin`, `jupyter`, `stress-app`

## 3. DATOS SEMILLA CARGADOS

| Tabla | Filas |
|-------|-------|
| `customers` | 50.000 |
| `products` | 5.000 |
| `orders` | 500.000 |
| `order_items` | 1.000.000 |
| `stress_logs` | 0 (se llena con Insert Flood) |

## 4. MECANISMOS DE ESTRÉS (Actividad 1)

La aplicación Next.js en `http://localhost:3001` tiene 4 mecanismos de estrés controlables desde el dashboard:

| Mecanismo | Qué hace | Recurso principal | Parámetros |
|-----------|----------|-------------------|------------|
| **HTTP Flood** | Workers que llaman a `/api/heavy` (PBKDF2-SHA256 intensivo en CPU) | CPU del contenedor `stress-app` | Concurrencia, duración |
| **Query Flood** | Consultas SELECT con 4 JOINs, GROUP BY, agregaciones y `generate_series` | CPU y RAM de PostgreSQL | Conexiones, duración |
| **Insert Flood** | `INSERT ... SELECT generate_series` en lotes en `stress_logs` | Disco (WAL + checkpoints) | Tamaño de lote, conexiones, duración |
| **Lock Contention** | `BEGIN` + `SELECT ... FOR UPDATE` + `UPDATE` + `pg_sleep` sobre las mismas filas | Bloqueos y serialización de transacciones | Transacciones, retención (ms), duración |

Cada mecanismo se puede iniciar y detener individualmente desde el dashboard, con un botón "Detener todo".

## 5. ACTIVIDAD 2 - ESTRÉS CONCURRENTE (COMPLETADA)

**Duración:** 5 minutos de ejecución concurrente.

**Carga simultánea:**
- HTTP Flood (concurrencia 20, 300 segundos)
- Query Flood (6 conexiones, 300 segundos)
- Notebook `training_ai_model.ipynb` en JupyterLab (`batch_size=1`, `IMG_RESIZE=2500`, `EPOCHS=10`)

**Monitoreo utilizado:**
- `htop` (F5 árbol, F4 filtro "docker")
- `watch -n1 'docker stats --no-stream'`
- `vmstat 2 60 > vmstat_estres.txt`
- `iostat -xz 2`
- `pg_stat_activity` y `pg_locks` dentro del contenedor postgres

**Procedimiento de detención y recuperación:**
1. Detener la web desde el dashboard (botón "Detener todo")
2. Interrumpir el kernel del notebook (botón cuadrado ⏹)
3. Esperar 2 minutos
4. Capturar la recuperación (CPU, RAM, conexiones, locks vuelven a la normalidad)

## 6. COMANDOS CLAVE (WSL Ubuntu)

```bash
# Entrar a la carpeta del proyecto
cd "C:/Users/ortiz/Desktop/2026-2/SISTEMAS OPERATIVOS/proyecto-so"

# Levantar contenedores
docker compose up -d --build

# Ver estado
docker ps

# Monitoreo en vivo
htop
watch -n1 'docker stats --no-stream'
vmstat 2 60 > vmstat_estres.txt

# PostgreSQL - conexiones por estado
docker exec -it postgres psql -U stressuser -d stressdb -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state ORDER BY 2 DESC;"

# PostgreSQL - locks esperando (granted = false)
docker exec -it postgres psql -U stressuser -d stressdb -c "SELECT count(*) FROM pg_locks WHERE NOT granted;"

# PostgreSQL - consultas activas más largas
docker exec -it postgres psql -U stressuser -d stressdb -c "SELECT pid, state, round(extract(epoch FROM (now() - query_start))::numeric, 2) AS segundos, left(query, 100) AS consulta FROM pg_stat_activity WHERE datname = current_database() AND state = 'active' ORDER BY segundos DESC LIMIT 10;"

# Detener todo
docker compose down

# Detener todo y borrar datos (cuidado)
docker compose down -v
```

## 7. CÁDENA CAUSAL (para el informe)

**Acción → Proceso afectado → Recurso saturado → Métrica observable → Decisión de gestión**

Ejemplo:
- Activé HTTP Flood → el proceso node se llenó de trabajo → se saturó la CPU → en htop se vio node al 150% y el load average superó el número de núcleos → bajé la cantidad de conexiones del ataque.

## 8. DECISIONES DE OPTIMIZACIÓN PROBABLES

| Problema | Comando / Acción |
|----------|------------------|
| Mucha CPU | `renice -n 10 -p <PID>` |
| Mucha CPU en Jupyter | `docker update --cpus 1.0 jupyter` |
| Demasiados workers en notebook | `num_workers=0` o `1` |
| RAM agotada en imágenes | Reducir `IMG_SIZE` en el notebook |
| RAM agotada en contenedor | `docker update --memory 3g jupyter` |

## 9. ENTREGABLES DEL PROYECTO

| Entregable | Porcentaje | Estado |
|------------|------------|--------|
| E1 App web + README | 20% | ✅ Completo (Next.js 14, 4 mecanismos, dashboard) |
| E2 Video YouTube (≥10 min, 8 escenas, todos los integrantes) | 30% | ⏳ Pendiente |
| E3 Repositorio publicado en GitHub | 20% | ⏳ Pendiente (este commit) |
| E4 Informe IEEE (≥4 páginas, abstract, introducción, marco teórico, metodología, resultados, análisis, conclusiones, ≥5 referencias) | 15% | ⏳ Pendiente |
| E5 Evidencias en PDF (capturas de htop, vmstat, iostat, docker stats, pg_stat_activity, pg_locks y archivos .txt) | 15% | ⏳ Pendiente |

## 10. LAS 8 ESCENAS DEL VIDEO (E2)

1. Presentación del grupo (todos aparecen y hablan)
2. Estado inicial: computador en reposo (línea base: docker ps, htop, docker stats)
3. Solo la página web: activa cada ataque por separado y muestra qué pasa
4. Análisis en htop: señala cuál proceso gasta más, qué métrica sube y qué decisión tomas
5. Solo el notebook de IA: ejecútalo y observa htop
6. Los dos al mismo tiempo: HTTP Flood + Query Flood + notebook de IA. Mínimo 5 minutos. Observa CPU, RAM y pg_stat_activity.
7. Optimización: aplica una solución y muestra si mejoró
8. Recuperación: detén todo, espera 2 minutos y captura cómo se calma el sistema

## 11. COMO COLOCAR LAS EVIDENCIAS (E5)

1. Abre Word o Google Docs.
2. Crea una sección por cada mecanismo y por la actividad concurrente.
3. Pega debajo de cada título la captura de pantalla correspondiente:
   - htop (con F5 árbol y F4 filtro "docker")
   - `docker stats --no-stream`
   - `vmstat_estres.txt` (contenido o captura)
   - Resultados de `pg_stat_activity` y `pg_locks`
   - Dashboard de `http://localhost:3001` con los mecanismos activos
4. Escribe una breve descripción debajo de cada captura (qué se ve, qué recurso se saturó, qué decisión se tomó).
5. Guarda el documento como PDF: `Evidencias_SO.pdf`.

## 12. ESTRUCTURA DE CARPETAS DEL REPOSITORIO

```
proyecto-so/
├── docker-compose.yml
├── compose-add-stress-app.yml
├── .env
├── .env.example
├── .gitignore
├── README.md
├── RESUMEN.md
├── initdb/
│   └── 01-extensions.sql
├── pgadmin/
│   └── servers.json
├── jupyter/
│   └── Dockerfile
├── notebooks/
│   └── training_ai_model.ipynb
└── stress-app/
    ├── Dockerfile
    ├── package.json
    ├── next.config.mjs
    ├── app/
    │   ├── page.tsx
    │   ├── layout.tsx
    │   ├── globals.css
    │   └── api/
    │       ├── health/route.ts
    │       ├── heavy/route.ts
    │       ├── metrics/route.ts
    │       ├── setup/route.ts
    │       └── stress/
    │           ├── stop-all/route.ts
    │           └── [mecanismo]/
    │               ├── start/route.ts
    │               └── stop/route.ts
    ├── components/
    │   ├── Dashboard.tsx
    │   ├── MechanismCard.tsx
    │   ├── MetricsCharts.tsx
    │   └── TopQueriesTable.tsx
    └── lib/
        ├── db.ts
        ├── db-metrics.ts
        ├── engine.ts
        ├── format.ts
        ├── params.ts
        ├── schema.ts
        ├── setup.ts
        ├── stats.ts
        ├── system-metrics.ts
        ├── types.ts
        └── mechanisms/
            ├── catalog.ts
            ├── index.ts
            ├── shared.ts
            ├── http-flood.ts
            ├── query-flood.ts
            ├── insert-flood.ts
            └── lock-contention.ts
```

---

**Nota:** Todos los datos medidos (CPU%, RAM%, latencias, conexiones) provienen de pruebas reales ejecutadas en el computador del estudiante. No se inventaron valores.