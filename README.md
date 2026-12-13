# Servidor de Aplicaciones Bajo Estrés

Laboratorio de **Sistemas Operativos** para observar, en una sola máquina Linux,
cómo cuatro contenedores compiten por **CPU, RAM, disco y bloqueos** de
PostgreSQL. Incluye un dashboard web en español, cuatro generadores de carga
controlables y datos semilla grandes para que las consultas sean realmente
costosas.

> Todo el código está completo y fue verificado con `npm run build` y
> `tsc --noEmit` sobre Next.js 14.2.35.

---

## 1. Descripción

El laboratorio levanta cuatro contenedores conectados a la red `stress-net`:

| Contenedor   | Imagen / build        | Puerto host | Función |
|--------------|-----------------------|-------------|---------|
| `postgres`   | `postgres:16`         | `5432`      | Base de datos con 50.000 clientes, 5.000 productos, 500.000 pedidos y 1.000.000 de líneas. `max_connections=200` y `pg_stat_statements` activo. |
| `pgadmin`    | `dpage/pgadmin4`      | `5050`      | Administración visual. El servidor queda pre-registrado. |
| `jupyter`    | `./jupyter/Dockerfile`| `8888`      | JupyterLab con PyTorch CPU, torchvision, numpy, pandas, matplotlib y psutil. |
| `stress-app` | `./stress-app`         | `3001`      | Next.js 14 (App Router + TypeScript) con dashboard y API de estrés. |

Los nombres de contenedor son fijos (`postgres`, `pgadmin`, `jupyter`,
`stress-app`) para poder aplicar límites con `docker update`, por ejemplo:

```bash
docker update --cpus 1.0 jupyter
```

**No hay límites de CPU/RAM por defecto**: aplicarlos es parte del experimento.
En `docker-compose.yml` quedaron comentados como ejemplo.

---

## 2. Arquitectura

```mermaid
flowchart LR
    USER[Usuario / navegador] -->|http://localhost:3001| APP
    USER -->|http://localhost:5050| PGA
    USER -->|http://localhost:8888| JUP

    subgraph HOST[Host Linux con Docker]
        subgraph NET[Red Docker: stress-net]
            APP[stress-app<br/>Next.js :3000]
            PG[(postgres:16<br/>:5432)]
            PGA[pgadmin<br/>:80]
            JUP[jupyter<br/>:8888]
        end
        APP -->|Pool pg + 4 mecanismos| PG
        APP -->|HTTP Flood loopback /api/heavy| APP
        PGA -->|SQL| PG
        JUP -.->|opcional: requests| APP
    end
```

Flujo de una medición:

1. El navegador llama `GET /api/metrics` cada 1,5 s.
2. La app consulta `pg_stat_activity` y `pg_locks` con el Pool de `pg`.
3. Lee CPU/RAM del contenedor desde `/sys/fs/cgroup` (cgroups v2).
4. Devuelve todo junto: recursos, conexiones, locks, top de consultas y estado
   de los cuatro mecanismos.
5. El dashboard guarda las últimas 60 muestras y dibuja las gráficas.

---

## 3. Estructura del repositorio

```text
MiniProyecto/
├── docker-compose.yml            # 4 servicios, red stress-net, healthchecks
├── compose-add-stress-app.yml    # override para agregar SOLO stress-app
├── .env.example                  # todas las variables configurables
├── .env                          # copia local (ignorada por git)
├── .gitignore
├── README.md
├── initdb/
│   └── 01-extensions.sql         # CREATE EXTENSION pg_stat_statements
├── pgadmin/
│   └── servers.json              # servidor PostgreSQL pre-registrado
├── jupyter/
│   └── Dockerfile                # JupyterLab + PyTorch CPU
├── notebooks/
│   └── training_ai_model.ipynb   # entrenamiento PyTorch + psutil
└── stress-app/
    ├── Dockerfile                # multi-stage (deps, builder, runner)
    ├── .dockerignore
    ├── package.json
    ├── package-lock.json         # generado con npm install
    ├── tsconfig.json
    ├── next.config.mjs           # output: standalone
    ├── next-env.d.ts
    ├── public/
    ├── app/
    │   ├── layout.tsx
    │   ├── page.tsx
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
        ├── db.ts                 # Pool de pg + conexiones dedicadas
        ├── db-metrics.ts         # pg_stat_activity / pg_locks
        ├── engine.ts             # motor en memoria + AbortController
        ├── format.ts
        ├── params.ts             # validación y clamping
        ├── schema.ts             # comprobación del esquema
        ├── setup.ts              # DDL + datos semilla
        ├── stats.ts              # contadores, promedio, p95
        ├── system-metrics.ts     # CPU/RAM desde cgroups v2
        ├── types.ts
        └── mechanisms/
            ├── catalog.ts        # metadatos y parámetros
            ├── index.ts          # registro de runners
            ├── shared.ts         # sleep cancelable, tipos
            ├── http-flood.ts
            ├── query-flood.ts
            ├── insert-flood.ts
            └── lock-contention.ts
```

`node_modules/`, `.next/` y `notebooks/.ipynb_checkpoints/` son generados y
están en `.gitignore`.

---

## 4. Requisitos

- Linux (probado en distribuciones con cgroups v2; en Docker Desktop funciona,
  pero las métricas de CPU/RAM usan el proceso Node como respaldo).
- Docker Engine 24 o superior.
- Docker Compose v2 (`docker compose`, no `docker-compose`).
- 8 GB de RAM recomendados (Jupyter + PyTorch + PostgreSQL + Next.js).
- 10 GB libres de disco (imágenes, WAL y datos semilla).
- Opcional en el host: `htop`, `sysstat` (para `iostat`), `procps` (`vmstat`).

Verificación rápida:

```bash
docker --version
docker compose version
```

---

## 5. Instalación paso a paso

```bash
# 1. Entrar al repositorio
cd MiniProyecto

# 2. Crear el archivo de variables (ya existe una copia local)
cp .env.example .env

# 3. Construir y levantar los 4 contenedores
docker compose up -d --build

# 4. Ver el estado (postgres debe estar "healthy")
docker compose ps

# 5. Comprobar la app y la conexión a PostgreSQL
curl http://localhost:3001/api/health
```

La primera construcción puede tardar **5–10 minutos** porque descarga PyTorch
CPU y compila Next.js. Las siguientes son mucho más rápidas por la caché.

Servicios disponibles:

| Servicio | URL | Credenciales |
|----------|-----|--------------|
| Dashboard | http://localhost:3001 | — |
| pgAdmin | http://localhost:5050 | `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` del `.env` (por defecto `admin@stress.local` / `admin123`) |
| JupyterLab | http://localhost:8888 | token = `JUPYTER_TOKEN` (por defecto `stress-token`) |
| PostgreSQL | `localhost:5432` | `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` |

En pgAdmin el servidor **“PostgreSQL - Laboratorio de Estrés”** ya aparece
registrado. Al abrirlo, escribe la contraseña `POSTGRES_PASSWORD` (por defecto
`stresspass`).

> Nota: `pgadmin/servers.json` contiene el usuario `stressuser` y la base
> `stressdb` escritos de forma fija. Si cambias `POSTGRES_USER` o
> `POSTGRES_DB`, edita ese archivo antes de levantar pgAdmin (o corrige el
> servidor desde la interfaz). La contraseña no se guarda en el archivo: se
> pide al conectar.

> Si usas una contraseña con caracteres especiales (`@`, `:`, `/`, `%`, `#`),
> la `DATABASE_URL` puede quedar mal formada. Para el laboratorio usa una
> contraseña alfanumérica o define `DATABASE_URL` manualmente con la
> contraseña codificada para URL.

---

## 6. Inicializar los datos

El esquema **no** se crea automáticamente al arrancar. Hay dos formas:

### Opción A: desde el dashboard

Pulsa **“Inicializar datos”** en la esquina superior derecha.

### Opción B: con curl

```bash
curl -X POST http://localhost:3001/api/setup \
  -H "Content-Type: application/json" \
  -d '{}'
```

La carga crea las tablas y genera:

| Tabla | Filas |
|-------|-------|
| `customers` | 50.000 |
| `products` | 5.000 |
| `orders` | 500.000 |
| `order_items` | 1.000.000 |
| `stress_logs` | 0 (se llena con Insert Flood) |

Puede tardar **entre 30 segundos y 2 minutos**. Es normal que la petición HTTP
permanezca abierta. Al terminar responde con los conteos y la duración.

Para consultar el estado sin modificar nada:

```bash
curl http://localhost:3001/api/setup
```

Para **regenerar** todo (borra los datos anteriores):

```bash
curl -X POST http://localhost:3001/api/setup \
  -H "Content-Type: application/json" \
  -d '{"force":true}'
```

La operación es idempotente y usa un `pg_advisory_lock` para que dos peticiones
simultáneas no carguen los datos dos veces.

---

## 7. Uso del dashboard

1. Abre http://localhost:3001.
2. Revisa los indicadores superiores: CPU%, RAM%, conexiones activas, locks en
   espera y latencia del dashboard.
3. En cada tarjeta ajusta los parámetros y pulsa **Iniciar**.
4. Observa las gráficas (últimas 60 muestras) y la tabla de consultas largas.
5. Pulsa **Detener** en la tarjeta o **Detener todo** para abortar los cuatro
   mecanismos a la vez.

Métricas que muestra:

- **CPU/RAM del contenedor**: leídas de cgroups v2. `cpuPercent = 100 %`
  equivale a **un núcleo** ocupado (igual que `docker stats`), por eso puede
  superar 100 % si no hay límite de CPU.
- **Conexiones por estado**: `active`, `idle`, `idle in transaction`,
  `idle in transaction (aborted)` y “otras”.
- **Locks en espera**: `pg_locks` con `granted = false`.
- **Latencia**: tiempo total de `/api/metrics` (incluye las consultas SQL).
- **Top 10 de consultas activas**: `pg_stat_activity`, ordenadas por duración.

Cada mecanismo registra **operaciones**, **errores**, **latencia promedio**,
**p95** y **workers activos**.

---

## 8. API

Todas las rutas usan el runtime Node.js y `Cache-Control: no-store`.

| Método y ruta | Body | Descripción |
|---------------|------|-------------|
| `POST /api/stress/[mecanismo]/start` | parámetros del mecanismo | Arranca en segundo plano. Responde de inmediato. |
| `POST /api/stress/[mecanismo]/stop` | — | Aborta el `AbortController`. |
| `POST /api/stress/stop-all` | — | Detiene los cuatro mecanismos. |
| `GET /api/metrics` | — | CPU, RAM, conexiones, locks, latencias y estado. |
| `GET /api/health` | — | Estado de la app y de PostgreSQL (503 si la BD falla). |
| `POST /api/setup` | `{ "force": boolean }` | Crea tablas y carga datos semilla. |
| `GET /api/setup` | — | Conteos actuales sin modificar nada. |
| `GET /api/heavy` | `?iteraciones=150000` | Endpoint CPU-intensivo (PBKDF2-SHA256). |

Nombres válidos de mecanismo: `http-flood`, `query-flood`, `insert-flood`,
`lock-contention`.

Ejemplos:

```bash
# HTTP Flood: 10 peticiones concurrentes durante 30 s
curl -X POST http://localhost:3001/api/stress/http-flood/start \
  -H "Content-Type: application/json" \
  -d '{"concurrencia":10,"duracionSegundos":30}'

# Query Flood: 4 conexiones durante 60 s
curl -X POST http://localhost:3001/api/stress/query-flood/start \
  -H "Content-Type: application/json" \
  -d '{"conexiones":4,"duracionSegundos":60}'

# Insert Flood: lotes de 2000 filas con 4 conexiones durante 60 s
curl -X POST http://localhost:3001/api/stress/insert-flood/start \
  -H "Content-Type: application/json" \
  -d '{"lote":2000,"conexiones":4,"duracionSegundos":60}'

# Lock Contention: 6 transacciones, 1500 ms de retención, 45 s
curl -X POST http://localhost:3001/api/stress/lock-contention/start \
  -H "Content-Type: application/json" \
  -d '{"transacciones":6,"retencionMs":1500,"duracionSegundos":45}'

# Detener uno / detener todo
curl -X POST http://localhost:3001/api/stress/query-flood/stop
curl -X POST http://localhost:3001/api/stress/stop-all
```

### Límites de seguridad

Los parámetros se acotan en el servidor (no se confía en el navegador):

| Límite | Valor |
|--------|-------|
| Duración máxima | 600 s |
| Concurrencia HTTP | 100 |
| Conexiones DB por mecanismo | 50 |
| Lote de inserción | 10.000 filas |
| Retención de lock | 10.000 ms |
| Iteraciones de `/api/heavy` | 600.000 |

PostgreSQL está configurado con `max_connections=200`; aun así, no se permite
que un solo mecanismo abra más de 50 conexiones.

---

## 9. Cada mecanismo y el recurso que satura

| Mecanismo | Qué hace el código | Recurso principal | Cómo observarlo |
|-----------|--------------------|-------------------|-----------------|
| **HTTP Flood** | Workers que llaman `/api/heavy`; cada petición ejecuta PBKDF2-SHA256 en el threadpool de Node. | CPU del contenedor `stress-app`, event loop y red loopback | `docker stats`, `htop`, gráfica de latencia |
| **Query Flood** | Consultas con 4 JOINs, `GROUP BY`, `ORDER BY`, agregaciones y `generate_series`. | CPU y RAM de PostgreSQL; posible `temp` en disco | `pg_stat_activity`, `docker stats`, `htop`, `iostat` |
| **Insert Flood** | `INSERT ... SELECT generate_series` de miles de filas por lote en `stress_logs`. | Disco (WAL + checkpoints), CPU de PostgreSQL | `iostat -xz 2`, `docker stats`, tamaño de WAL |
| **Lock Contention** | `BEGIN` + `SELECT ... FOR UPDATE` + `UPDATE` + `pg_sleep` sobre las mismas filas. | Bloqueos y serialización de transacciones | `pg_locks`, `pg_stat_activity`, dashboard |

---

## 10. Comandos de monitoreo

### 10.1 Recursos del host

```bash
# CPU, RAM y procesos (buscar node/postgres con F4)
htop

# Estadísticas globales: r = procesos en cola, wa = espera de E/S
vmstat 2 30

# Disco: %util, await y aqu-sz por dispositivo
iostat -xz 2

# Estadísticas de todos los contenedores (CPU, RAM, red, bloque)
docker stats

# Una sola foto
docker stats --no-stream
```

Lectura rápida de `vmstat`:

- `r` alto: procesos esperando CPU.
- `wa` alto: espera de disco (Insert Flood).
- `si`/`so` distintos de 0: swap (mala señal; revisa límites de RAM).
- `bi`/`bo` altos: lectura/escritura de bloques.

Lectura rápida de `iostat`:

- `%util` cerca de 100: disco saturado.
- `await` creciente: latencia de E/S.
- `aqu-sz` alto: cola de peticiones al disco.

### 10.2 PostgreSQL

```bash
docker exec -it postgres psql -U stressuser -d stressdb
```

Consultas de diagnóstico:

```sql
-- 1. Conexiones por estado
SELECT state, count(*)
FROM pg_stat_activity
WHERE datname = current_database()
GROUP BY state
ORDER BY 2 DESC;

-- 2. Sesiones esperando un lock
SELECT pid, usename, state, wait_event_type, wait_event,
       now() - query_start AS duracion,
       left(query, 120) AS consulta
FROM pg_stat_activity
WHERE wait_event_type = 'Lock'
ORDER BY duracion DESC;

-- 3. Locks NO concedidos, con la consulta que los bloquea
SELECT l.pid,
       l.locktype,
       l.relation::regclass AS tabla,
       l.mode,
       l.granted,
       a.state,
       left(a.query, 100) AS consulta
FROM pg_locks l
LEFT JOIN pg_stat_activity a ON a.pid = l.pid
WHERE NOT l.granted;

-- 4. Consultas activas más largas
SELECT pid, state, wait_event_type, wait_event,
       round(extract(epoch FROM (now() - query_start))::numeric, 2) AS segundos,
       left(regexp_replace(query, '\s+', ' ', 'g'), 120) AS consulta
FROM pg_stat_activity
WHERE datname = current_database()
  AND state = 'active'
  AND pid <> pg_backend_pid()
ORDER BY segundos DESC
LIMIT 10;

-- 5. Top de consultas por tiempo total (pg_stat_statements)
SELECT calls,
       round(total_exec_time::numeric, 2) AS total_ms,
       round(mean_exec_time::numeric, 2)  AS promedio_ms,
       rows,
       left(query, 100) AS consulta
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;

-- 6. WAL generado y tamaño de la carpeta WAL
SELECT pg_size_pretty(
         pg_wal_lsn_diff(pg_current_wal_lsn(), '0/0')
       ) AS wal_total;
SELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();

-- 7. Tamaño de las tablas
SELECT relname,
       pg_size_pretty(pg_total_relation_size(relid)) AS tamano
FROM pg_catalog.pg_statio_user_tables
ORDER BY pg_total_relation_size(relid) DESC;

-- 8. Reiniciar estadísticas de pg_stat_statements
SELECT pg_stat_statements_reset();
```

Si `pg_stat_statements` no existe porque el volumen ya estaba creado:

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
```

(Requiere que el contenedor se haya iniciado con
`shared_preload_libraries=pg_stat_statements`; en este compose ya está así.)

### 10.3 Procesos dentro de los contenedores

```bash
# PID del proceso principal y sus hilos
docker inspect -f '{{.State.Pid}}' postgres
docker inspect -f '{{.State.Pid}}' stress-app
top -H -p "$(docker inspect -f '{{.State.Pid}}' stress-app)"

# Uso de recursos en vivo
docker stats postgres stress-app jupyter
```

---

## 11. Cómo explicar el estrés

### HTTP Flood

El código crea N workers. Cada worker hace `fetch('/api/heavy')` en bucle. El
endpoint ejecuta **PBKDF2-SHA256**, una función de derivación de claves
deliberadamente costosa, en el **threadpool de libuv**. Con 10–50 peticiones
concurrentes se saturan los núcleos asignados al contenedor. La CPU sube, el
event loop compite con las peticiones y la latencia del dashboard aumenta. La
memoria se mantiene baja porque PBKDF2 no reserva buffers grandes; por eso este
mecanismo es ideal para **CPU del contenedor de la app**, no para RAM.

### Query Flood

Cada conexión ejecuta una consulta analítica que recorre cientos de miles de
pedidos, hace JOIN con clientes, líneas y productos, agrupa por ciudad y
categoría, ordena por ventas y usa `generate_series` para añadir trabajo. El
motor consume CPU en hash joins, agregaciones y ordenamientos. Si el
planificador necesita más memoria que `work_mem`, escribe archivos temporales y
entonces también aparece actividad de disco. En `pg_stat_activity` se ven las
conexiones `active` y en `pg_stat_statements` sube el tiempo de ejecución.

### Insert Flood

Cada lote es un `INSERT ... SELECT` con `generate_series`, es decir, miles de
filas en una sola sentencia. PostgreSQL debe construir las filas, actualizar
índices, escribir registros **WAL** y, con `synchronous_commit=on`, forzar la
sincronización a disco. Los checkpoints y el autovacuum añaden trabajo
adicional. El resultado se ve en `iostat` (`%util`, `await`), en el crecimiento
de `pg_wal` y en la CPU del contenedor `postgres`. La tabla `stress_logs`
almacena un `jsonb` por fila para que el WAL no sea trivialmente pequeño.

### Lock Contention

Cada transacción hace:

```sql
BEGIN;
SELECT id FROM products WHERE id = $1 FOR UPDATE;  -- lock exclusivo
UPDATE products SET stock = stock + 1 WHERE id = $1;
SELECT pg_sleep(1.5);                              -- retiene el lock
COMMIT;                                            -- libera
```

Como todos los workers apuntan a las mismas 3 filas, las transacciones se
serializan. Mientras una duerme con el lock tomado, las demás aparecen en
`pg_locks` con `granted = false` y en `pg_stat_activity` con
`wait_event_type = 'Lock'`. No es un mecanismo de CPU: es un mecanismo de
**concurrencia y espera**, útil para explicar interbloqueos, colas de espera y
transacciones largas.

---

## 12. Experimentos con `docker update`

El compose no define límites. Aplícalos en caliente y observa el cambio:

```bash
# Limitar la app a 1 núcleo y ver cómo se encola el HTTP Flood
docker update --cpus 1.0 stress-app

# Limitar PostgreSQL a medio núcleo
docker update --cpus 0.5 postgres

# Limitar Jupyter a 2 núcleos
docker update --cpus 2.0 jupyter

# Limitar la memoria de la app a 512 MB (sin swap adicional)
docker update --memory 512m --memory-swap 512m stress-app
```

Sugerencias de guion para la sustentación:

1. Mide la línea base con `docker stats --no-stream`.
2. Lanza HTTP Flood con `concurrencia=20` y observa CPU y latencia.
3. Aplica `docker update --cpus 0.5 stress-app` y repite: la latencia sube y
   las operaciones por segundo bajan.
4. Lanza Query Flood y compara CPU de `postgres` con `docker stats`.
5. Lanza Insert Flood y muestra `iostat -xz 2` y el crecimiento del WAL.
6. Lanza Lock Contention y muestra `pg_locks` con `granted=false`.
7. Pulsa **Detener todo** y verifica que las conexiones y locks desaparecen.

Para quitar el límite de CPU puedes usar `docker update --cpus 0 <servicio>`.
Para quitar límites de memoria y volver al estado original, recrea el
contenedor:

```bash
docker compose up -d --force-recreate postgres
```

---

## 13. Agregar SOLO `stress-app` a un compose existente

Si ya tienes un `docker-compose.yml` con `postgres`, `pgadmin` y `jupyter`,
**no necesitas modificarlo**. Usa el archivo de override incluido:

```bash
docker compose \
  -f docker-compose.yml \
  -f compose-add-stress-app.yml \
  up -d --build stress-app
```

`compose-add-stress-app.yml` solo declara el servicio `stress-app` y la red
`stress-net` como externa.

Debes revisar tres cosas:

1. **Nombre del servicio de PostgreSQL.** El override usa
   `depends_on: postgres`. Si en tu compose se llama distinto, cámbialo.
2. **Red compartida.** El override marca `stress-net` como `external: true`.
   Si tu red real es otra (por ejemplo `miapp_default`), cambia:

   ```yaml
   networks:
     stress-net:
       name: miapp_default
       external: true
   ```

   Asegúrate de que el servicio de PostgreSQL esté conectado a esa misma red.
   Si no existe ninguna red común, créala y conéctala:

   ```bash
   docker network create stress-net
   docker network connect stress-net <contenedor_postgres>
   ```

3. **Credenciales.** `DATABASE_URL` se arma con `POSTGRES_USER`,
   `POSTGRES_PASSWORD` y `POSTGRES_DB`. Si tu base usa otros valores, defínelos
   en el `.env` o escribe la URL completa.

Si tu `postgres` no tiene `healthcheck`, cambia la dependencia a:

```yaml
depends_on:
  postgres:
    condition: service_started
```

También puedes copiar el bloque `stress-app` del `docker-compose.yml`
principal dentro de tu compose existente y agregar el servicio a tu red
actual; el resultado es equivalente.

---

## 14. JupyterLab

- URL: http://localhost:8888
- Token: valor de `JUPYTER_TOKEN` (por defecto `stress-token`).
- Notebook: `notebooks/training_ai_model.ipynb` (montado en `/workspace`).

El notebook:

1. Genera 60.000 muestras sintéticas.
2. Entrena una red MLP con PyTorch en CPU durante 5 épocas.
3. Mide CPU/RAM del proceso con `psutil`.
4. Grafica pérdida y memoria.
5. Opcionalmente llama a la API de `stress-app` por la red interna
   (`http://stress-app:3000`).

Para una demostración de contención de CPU entre contenedores:

```bash
docker update --cpus 1.0 jupyter
# Ejecuta el entrenamiento y, en paralelo, lanza HTTP Flood o Query Flood
```

---

## 15. Lista de verificación

1. `docker compose ps` muestra los 4 contenedores `Up`; `postgres` y
   `stress-app` aparecen `healthy`.
2. `curl http://localhost:3001/api/health` responde `status: ok` y
   `database.ok: true`.
3. `curl http://localhost:3001/api/setup` muestra `initialized: true` (después
   de inicializar).
4. El dashboard abre en http://localhost:3001 y actualiza las gráficas cada
   1,5 s.
5. `docker stats` muestra los 4 contenedores con consumo distinto de cero.
6. **HTTP Flood**: al iniciarlo sube la CPU de `stress-app` y se ven consultas
   a `/api/heavy` en los logs; al detenerlo baja.
7. **Query Flood**: `pg_stat_activity` muestra conexiones `active` y el
   dashboard lista consultas largas; la CPU de `postgres` sube.
8. **Insert Flood**: `iostat -xz 2` muestra actividad y el WAL crece; el
   contador de operaciones del dashboard aumenta muy rápido.
9. **Lock Contention**: `SELECT count(*) FROM pg_locks WHERE NOT granted;`
   devuelve un número mayor que 0 y `wait_event_type='Lock'` aparece en
   `pg_stat_activity`.
10. **Detener** de cada tarjeta funciona y **Detener todo** deja los cuatro
    mecanismos inactivos.
11. `pg_stat_statements` devuelve filas después de ejecutar cargas SQL.
12. `docker update --cpus 0.5 stress-app` cambia el rendimiento observable.
13. `docker compose down` detiene todo; `docker compose down -v` borra también
    los datos (¡cuidado!).

---

## 16. Errores comunes y solución

| Síntoma | Causa probable | Solución |
|---------|----------------|----------|
| `bind: address already in use` / puerto ocupado | Otro proceso usa 5432, 5050, 8888 o 3001 | Cambia el puerto en `.env` (por ejemplo `STRESS_APP_PORT=3002`) y `docker compose up -d`. |
| `permission denied while trying to connect to the Docker daemon` | El usuario no pertenece al grupo `docker` | `sudo usermod -aG docker $USER`, cierra sesión y vuelve a entrar (o `newgrp docker`). |
| `getaddrinfo ENOTFOUND postgres` | La app no está en la red `stress-net` o el host es incorrecto | Revisa `docker network inspect stress-net`; usa el nombre del servicio (`postgres`) como host. |
| `password authentication failed for user "stressuser"` | El volumen se creó con otra contraseña y cambiaste `.env` | Vuelve a la contraseña anterior o recrea el volumen: `docker compose down -v` (borra datos). |
| `relation "orders" does not exist` | No se ejecutó `/api/setup` | Pulsa “Inicializar datos” o `POST /api/setup`. |
| `pg_stat_statements` no aparece | El volumen ya existía sin la extensión, o faltó `shared_preload_libraries` | `docker exec -it postgres psql -U stressuser -d stressdb -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements;"`. Si sigue fallando, recrea con `docker compose down -v`. |
| pgAdmin no muestra el servidor | `servers.json` no se montó o el volumen de pgAdmin ya existía | Revisa `docker compose logs pgadmin`; elimina el volumen `stress-pgadmin-data` y vuelve a levantar. |
| Jupyter pide token y no entra | El token del `.env` no coincide | Usa exactamente `JUPYTER_TOKEN`; también puedes verlo con `docker compose exec jupyter printenv JUPYTER_TOKEN`. |
| El build de Jupyter muere (`Killed`, OOM) | PyTorch necesita RAM/espacio | Libera RAM, añade swap o construye con más memoria; el build es el paso más pesado. |
| `next build` falla por memoria | Build de Next en máquina pequeña | Cierra otros servicios; intenta `NODE_OPTIONS=--max-old-space-size=4096 docker compose build stress-app`. |
| CPU/RAM del dashboard siempre en 0 % en macOS/Windows | No hay cgroups v2 compatibles | Es esperado: se usa el proceso Node como respaldo. El laboratorio está pensado para Linux. |
| HTTP Flood no genera carga | `SELF_BASE_URL` incorrecto o puerto interno cambiado | Dentro del contenedor Next escucha en `3000`; revisa `SELF_BASE_URL` y `PORT`. |
| `Ya hay una inicialización de datos en curso` | Dos peticiones simultáneas a `/api/setup` | Espera a que termine la primera; el bloqueo se libera solo. |
| `Lock Contention` falla al iniciar | No existen las filas 1..3 de `products` | Ejecuta `/api/setup` primero. |
| El dashboard marca error de métricas | PostgreSQL caído o credenciales incorrectas | `docker compose ps`, `docker compose logs postgres`, `curl /api/health`. |
| Los cambios del `.env` no se aplican a PostgreSQL | El volumen conserva la configuración inicial | Los cambios de usuario/clave solo aplican en un volumen nuevo; usa `down -v` con cuidado. |

---

## 17. Limpieza

```bash
# Detener y eliminar contenedores/red (conserva los volúmenes)
docker compose down

# Eliminar también los datos de PostgreSQL y pgAdmin
docker compose down -v

# Eliminar las imágenes construidas
docker image rm stress-app:latest stress-jupyter:latest
```

---

## 18. Notas de seguridad

- Este laboratorio está diseñado para ejecutarse en **localhost**. No expongas
  los puertos a Internet: no tiene autenticación en el dashboard y permite
  lanzar cargas intensivas.
- Las contraseñas del `.env` son de ejemplo. Cámbialas si vas a compartir la
  máquina.
- Los mecanismos tienen límites de seguridad, pero aun así pueden degradar el
  rendimiento del equipo. Usa **Detener todo** si algo se sale de control.
- El endpoint `/api/heavy` es público dentro de la app; no lo publiques fuera
  del laboratorio.
