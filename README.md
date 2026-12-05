# SmartLife — riesgo de fallecimiento en pacientes hospitalizados por COVID-19 con regresión logística concurrente y distribuida en Go

**CC65 – Programación Concurrente y Distribuida · Trabajo Final 2026-20 · UPC**

![Interfaz de SmartLife](docs/img/interfaz.png)

| Integrante | Código | Rol |
|---|---|---|
| Gómez Rubina, Luis David | U20221C621 | Coordinador del grupo |
| Olivera Álvarez, Lizbeth Teresita | U201616851 | Integrante |
| Zegarra Garcia, Luis Enrique | U202123273 | Integrante |

Docente: Montalvo García Peter Jonathan

*Última actualización: 4 de diciembre de 2026 (entrega final · TB2).*

**En resumen:** un clúster de 3 nodos en Go entrena una regresión logística sobre 1 050 000 hospitalizaciones; una API REST
con JWT, MongoDB y Redis predice el riesgo de un paciente en menos de 100 ms; y la interfaz web SmartLife (React) muestra el
entrenamiento, el clúster y el impacto social en tiempo real por WebSocket. Todo se levanta con `docker compose up`.

## Problema y pregunta de impacto social

Caso 1 del enunciado: *Predicción de riesgo epidemiológico nacional (COVID-19)* con **Logistic Regression Distribuida**.

> Cuando un paciente con COVID-19 ingresa a un hospital del Perú, ¿qué probabilidad tiene de fallecer según su edad, sexo,
> vacunación previa, región y momento de la pandemia?

La respuesta sirve para priorizar camas UCI y oxígeno en los hospitales con pacientes de mayor riesgo y para focalizar las
campañas de refuerzo en los grupos donde la vacuna previa más reduce la mortalidad. El modelo **apoya la asignación de
recursos; nunca decide negar atención a nadie** (ver sección de responsabilidad ética en el informe).

## Dataset

Plataforma Nacional de Datos Abiertos del Perú (MINSA). Búsqueda usada: "HOSPITALIZADOS VACUNADOS Y FALLECIDOS POR COVID 19"
(https://www.datosabiertos.gob.pe/?query=HOSPITALIZADOS%20VACUNADOS%20Y%20FALLECIDOS%20POR%20COVID%2019&sort_by=changed&sort_order=DESC).

| Fuente | Archivo | Uso |
|---|---|---|
| [Hospitalizados, vacunados y fallecidos por COVID-19](https://www.datosabiertos.gob.pe/dataset/hospitalizados-vacunados-y-fallecidos-por-covid-19) · [recurso CSV](https://www.datosabiertos.gob.pe/dataset/hospitalizados-vacunados-y-fallecidos-por-covid-19/resource/89513307-af15-49f3-9045) | `TB_HOSP_VAC_FALLECIDOS.csv`, `Diccionario de variables.xlsx` | entrenamiento y prueba (este entregable) |
| [Fallecidos, hospitalizados y vacunados por COVID-19](https://www.datosabiertos.gob.pe/dataset/fallecidos-hospitalizados-y-vacunados-por-covid-19) | `TB_FALLECIDO_HOSP_VAC.csv`, `DD_TB_FALLECIDOS_HOSP_VAC_0.xlsx` | solo fallecidos (124 485 filas, 81 % no hospitalizados): no sirve para entrenar, se descartó |

Están versionados el CSV original (`data/raw/TB_HOSP_VAC_FALLECIDOS.csv`), el de entrenamiento (`data/train_1M.csv`) y el de prueba real (`data/test.csv`); `hospitalizados_limpio.csv` se genera con los scripts.

| Etapa | Filas | Descripción |
|---|---|---|
| Original `TB_HOSP_VAC_FALLECIDOS.csv` | 155 345 | una fila por hospitalización, 42 columnas, 2020–2025, datos anonimizados |
| Limpio `data/hospitalizados_limpio.csv` | 143 309 | sin filas con edad o sexo faltante; 8 columnas; 26.0 % fallecidos |
| Prueba `data/test.csv` | 28 644 | 20 % de las **personas**, solo datos reales |
| Entrenamiento `data/train_1M.csv` | **1 050 000** | 114 665 reales + 935 335 sintéticas (bootstrap estratificado, edad ± 2 años, semilla 42) |

Variable objetivo: `cdc_fallecido_covid`. Variables de entrada: edad, sexo, **dosis aplicadas al menos 14 días antes del
ingreso** (0, 1, 2, 3+), fabricante de la primera dosis previa, departamento de domicilio y periodo de ingreso (ola).
Se excluyen las variables que ocurren después del ingreso (UCI, oxígeno, ventilación, evolución) y `flag_vacuna`, que cuenta
dosis posteriores a la hospitalización y filtra el resultado (fuga de información: 62.9 % de mortalidad con 0 dosis frente a
0.4 % con 4; con las dosis previas reales el efecto es 29.2 % → 5.9 %).

## Arquitectura

```
Navegador ──HTTP + WebSocket──> ui (Go, :3000) ──/api y /ws──> API coordinadora (Go, :8080) ──TCP──> nodo1 · nodo2 · nodo3 (:9091)
  (SPA React)                  sirve la SPA                        │            │
                               y hace de proxy                  MongoDB       Redis
```

| Parte | Carpeta | Qué hace | Entregable |
|---|---|---|---|
| A — Cargador concurrente | `cargador/`, `comun/datos.go` | lee el CSV por bloques: productor → W workers → agregador | PC3 |
| B — Entrenamiento distribuido | `entrenador/`, `comun/modelo.go`, `comun/cluster.go`, `nodo/` | regresión logística; gradiente repartido entre goroutines (PC3) y entre 3 nodos por TCP (PC4) | PC3 · PC4 |
| C — API de predicciones | `api/` | REST en Go: predicción < 100 ms, entrenamiento en el clúster, JWT, MongoDB, Redis, Swagger | PC4 |
| D — Tiempo real e impacto | `api/hub.go`, `api/impacto.go`, `api/logs.go`, `comun/recursos.go` | WebSocket con el avance del entrenamiento, métricas y logs; impacto social y simulador de escenarios | TB2 |
| E — Interfaz web SmartLife | `web/` (React), `ui/` (servidor Go), `Dockerfile.ui` | SPA con acceso, inicio, evaluación de pacientes, impacto social, entrenamiento y panel de administración | TB2 |

**Topología en estrella (parameter server).** La API guarda los pesos; en cada época envía los pesos a los 3 nodos, cada nodo
devuelve el gradiente de su rango de filas y la API los suma y actualiza. Se eligió frente a una topología en anillo
porque necesitamos un punto de suma, usa 2 saltos de red por época en lugar de N y, si un nodo cae, su rango se reasigna a otro
nodo sin detener el entrenamiento.

## Levantar el sistema

Requisitos: Docker Desktop. Go 1.26 y Node 22 solo hacen falta para las pruebas y para desarrollar la interfaz. Los comandos
están escritos para PowerShell en Windows.

```powershell
copy .env.example .env                 # editar JWT_SECRETO, ADMIN_EMAIL y ADMIN_PASSWORD (.env no se sube a GitHub)
docker compose config --quiet          # valida el archivo
docker compose up --build -d           # construye y levanta los 7 servicios
docker compose ps                      # estado y puertos
start http://localhost:3000            # interfaz SmartLife (ingresar con ADMIN_EMAIL / ADMIN_PASSWORD o crear una cuenta)
docker compose logs -f api             # peticiones atendidas
docker compose stop nodo2              # simular la caída de un nodo (se ve en el panel; docker compose start nodo2 lo recupera)
```

| Servicio | IP en `my_network` | Puerto en el host |
|---|---|---|
| nodo1 · nodo2 · nodo3 | 172.20.0.2 · .3 · .4 (:9091) | 19091 · 29091 · 39091 |
| api | 172.20.0.10 | 8080 |
| mongo | 172.20.0.20 | 27017 |
| redis | 172.20.0.21 | 6379 |
| **ui** | 172.20.0.30 | **3000** |

Para desarrollar la interfaz sin Docker (con la API corriendo en `:8080` y `CORS_ORIGENES` incluyendo `http://localhost:5173`):

```powershell
cd web; npm install; npm run dev        # http://localhost:5173, con proxy de /api y /ws a la API
npm run build                           # compila a web/dist (lo hace Dockerfile.ui)
```

## Interfaz web SmartLife (`web/`)

React 19 + Vite + TypeScript, React Router y Recharts. El token JWT se guarda en `sessionStorage` (se borra al cerrar la
pestaña) y las páginas de administración solo aparecen para el rol `admin` (la API además responde 403).

| Módulo | Quién lo ve | Qué muestra |
|---|---|---|
| Acceso | todos | ingreso y registro; cifras del sistema en vivo |
| 01 · Inicio | usuario | modelo vigente (versión, AUC), nodos activos, latencia p95 en vivo, «de cada 100 personas» |
| 02 · Evaluar un paciente | usuario | formulario de admisión → probabilidad, escala de triaje, factores que empujan el resultado, latencia y caché; comparación con el mismo paciente vacunado; **aviso de uso responsable siempre visible** |
| 03 · Impacto social | usuario | mortalidad real y riesgo predicho por edad, dosis, periodo y departamento; fallecidos que el modelo habría detectado; simulador de escenarios de vacunación |
| 04 · Entrenamiento | admin | épocas, tasa y nodos → curva de pérdida en vivo, estado de cada nodo y reasignaciones; historial |
| 05 · Clúster y métricas | admin | diagrama en estrella con el estado de los nodos (CPU, memoria, goroutines), percentiles de `/predecir`, predicciones por segundo, caché, MongoDB y Redis, registro de la API en vivo |

El contenedor `ui` (`ui/main.go`) sirve la SPA compilada y hace de proxy inverso de `/api/*` y `/ws` hacia la API, así el
navegador solo habla con el puerto 3000. `Dockerfile.ui` es multi-etapa: Node compila la SPA, Go compila el servidor y la
imagen final (Alpine) solo lleva los dos resultados.

## Tiempo real (WebSocket)

`GET /ws?token=<JWT>`. Un **hub** en una sola goroutine es dueño del conjunto de clientes y recibe por canales los
registros, las salidas y los mensajes a difundir; cada cliente tiene un canal de envío con buffer y su propia goroutine
escritora. Un cliente lento se descarta en lugar de frenar a los demás. Mensajes JSON `{tipo, datos, hora}`:

| Tipo | Para | Cuándo |
|---|---|---|
| `hola` | todos | al conectarse (rol y versión del modelo) |
| `metricas` | todos | cada 2 s: latencias, predicciones por segundo, caché y estado de los nodos con su uso de recursos |
| `entrenamiento_inicio` · `entrenamiento_epoca` · `entrenamiento_fin` · `entrenamiento_error` | todos | durante un entrenamiento (las épocas se agrupan cada 50 ms) |
| `log` | admin | cada línea del registro de la API |

## Políticas de seguridad

- **Autenticación:** contraseñas con bcrypt; JWT firmado (HS256) con expiración de 1 hora y rol (`usuario` o `admin`).
  `/entrenar` y `/logs` exigen rol admin; el WebSocket exige un token válido.
- **CORS con lista blanca:** solo los orígenes de `CORS_ORIGENES` (en Docker, `http://localhost:3000`); un preflight de otro
  origen recibe 403 y el WebSocket valida el `Origin`.
- **Límite de intentos de login:** 5 contraseñas incorrectas en un minuto desde el mismo cliente → 429 con `Retry-After`.
- **Cabeceras:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; la interfaz
  envía además `Content-Security-Policy`.
- **Secretos fuera del repositorio:** `.env` está en `.gitignore`; `.env.example` solo tiene valores de ejemplo.
- **Uso responsable:** cada predicción incluye el aviso «Apoya la priorización de recursos; no reemplaza el juicio clínico ni
  debe usarse para negar atención», y el simulador advierte que estima una asociación, no un efecto causal.

**Dockerfile.** Usa la estructura básica (`FROM golang`, `WORKDIR`, `COPY`, `EXPOSE`, `CMD`), pero compila en la
construcción (`RUN go mod download` y `RUN go build`) en lugar de `CMD ["go","run",...]`: el proyecto es un módulo con varios
paquetes y dependencias (drivers de MongoDB y Redis, JWT, bcrypt), y así no se descargan ni se compilan en cada arranque, el
contenedor inicia al instante y los errores aparecen al construir. Un mismo Dockerfile sirve a la API y a los nodos
(`ARG PROGRAMA=api|nodo`).

## API

Documentación interactiva (Swagger): http://localhost:8080/docs

| Método | Ruta | Autenticación | Qué hace |
|---|---|---|---|
| GET | `/salud` | — | estado de la API, MongoDB, Redis y nodos |
| POST | `/registro` | — | crea un usuario (contraseña con bcrypt) |
| POST | `/login` | — | token JWT válido por 1 hora |
| POST | `/predecir` | — | probabilidad de fallecer de un paciente, riesgo y factores (< 100 ms) |
| POST | `/entrenar` | JWT, rol admin | entrena en el clúster TCP y activa el modelo nuevo |
| GET | `/modelo` | — | pesos, odds ratios, métricas y categorías válidas |
| GET | `/cluster` | — | topología y estado de los nodos |
| GET | `/metricas` | — | latencias p50/p95/p99, caché y conteos de las bases de datos |
| GET | `/entrenamientos` · `/predicciones` | JWT | historial guardado en MongoDB |
| GET | `/impacto` | — | impacto del modelo sobre los 28 644 pacientes reales de prueba, por edad, dosis, periodo y departamento |
| POST | `/simular` | — | escenario de vacunación (`edad_minima`, `dosis`, `fabricante`) → fallecimientos esperados antes y después |
| GET | `/logs` | JWT, rol admin | últimas líneas del registro de la API |
| GET | `/ws?token=` | JWT | canal WebSocket en tiempo real |

Ejemplo:

```powershell
curl -X POST http://localhost:8080/predecir -H "Content-Type: application/json" `
  -d '{"edad":78,"sexo":"M","dosis_previas":0,"fabricante":"NINGUNA","departamento":"LIMA","periodo":"2021-S1"}'
```

**Bases de datos.** MongoDB (base `covid`): colecciones `usuarios`, `modelos`, `entrenamientos` y `predicciones`. Redis:
`modelo:actual` (modelo vigente), `pred:*` (respuestas de `/predecir`, 1 hora) y contadores `metricas:*`.

**Postman.** Importar `postman/TB2.postman_collection.json` y `postman/tb2.postman_environment.json`, escribir `adminEmail` y
`adminPassword` en el entorno y ejecutar la colección: 37 peticiones en 8 carpetas con 112 pruebas automáticas (códigos,
< 100 ms, caché, JWT, entrenamiento, impacto, simulador, CORS, cabeceras, límite de login, WebSocket con token e interfaz).
La colección de la PC4 (`PC4.postman_collection.json`) se mantiene.

## Ejecutar (Entregable 1)

```powershell
pip install -r python/requirements.txt
python python/limpieza.py && python python/aumento.py            # datos: limpio, train_1M.csv (1 050 000 filas) y test.csv (real)
go run ./cargador   data/train_1M.csv 24                          # Parte A: <archivo> <workers>
go run ./entrenador data/train_1M.csv data/test.csv 24 500 1.0    # Parte B: <train> <test> <workers> <épocas> <tasa> [lote]
go test ./...                                                     # go test -race ./... necesita cgo: en Windows, desde WSL
powershell -ExecutionPolicy Bypass -File bench/run_bench.ps1 ; python bench/analyze.py
```

## Diseño concurrente

- **Carga (fan-out / fan-in):** un productor lee el archivo en bloques de 4 MB cortando siempre en un salto de línea y los
  envía por un canal; W workers parsean, validan y codifican (one-hot, edad estandarizada) cada bloque en memoria propia y
  envían el resultado por otro canal; el agregador los ordena por índice de bloque. Sin memoria compartida ni mutex.
- **Entrenamiento (paralelismo de datos):** en cada iteración W goroutines calculan el gradiente parcial de su rango de filas
  en un buffer propio y lo envían por un canal; la goroutine principal es la única que suma los parciales (en orden fijo) y
  actualiza los pesos. Es el esquema *parameter server* síncrono que en el Entregable 2 se reparte entre nodos por TCP.
- **Resultado determinista:** la pérdida final y las métricas son idénticas con 1 y con 24 workers.
- **Predicción:** pool de workers sobre rangos disjuntos del conjunto de prueba.

## Resultados del Entregable 1 (Ryzen 9 7900X3D, 12 núcleos / 24 hilos, 1 050 000 filas, 100 épocas, media recortada de 10 corridas)

| Workers | Carga (s) | Speedup carga | Entrenamiento (s) | Speedup entren. | Eficiencia | Total (s) | Speedup total | Pérdida final | AUC | CPU (s) | Memoria máx. (MB) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 0.340 | 1.00× | 8.154 | 1.00× | 100 % | 8.494 | 1.00× | 0.450189 | 0.8104 | 7.6 | 583 |
| 2 | 0.194 | 1.75× | 4.210 | 1.94× | 97 % | 4.404 | 1.93× | 0.450189 | 0.8104 | 9.0 | 592 |
| 4 | 0.142 | 2.40× | 2.014 | 4.05× | 101 % | 2.156 | 3.94× | 0.450189 | 0.8104 | 8.7 | 611 |
| 8 | 0.124 | 2.75× | 1.157 | 7.05× | 88 % | 1.280 | 6.63× | 0.450189 | 0.8104 | 9.4 | 688 |
| 12 | 0.101 | 3.35× | 0.868 | 9.39× | 78 % | 0.970 | 8.76× | 0.450189 | 0.8104 | 10.0 | 723 |
| **16** | 0.096 | 3.53× | 0.698 | **11.69×** | 73 % | 0.794 | 10.70× | 0.450189 | 0.8104 | 10.9 | 715 |
| 24 | 0.112 | 3.03× | 0.896 | 9.10× | 38 % | 1.008 | 8.42× | 0.450189 | 0.8104 | 11.3 | 714 |

El speedup del entrenamiento crece casi linealmente hasta 8 workers y alcanza su máximo con **16** (11.7×); con 24 (hilos SMT) baja porque cada iteración dura pocos milisegundos y el cálculo está limitado por el ancho de banda de memoria. La pérdida final y el AUC son idénticos en todas las configuraciones: el paralelismo no cambia el resultado.

Modelo final (500 épocas, tasa 1.0, batch completo): AUC **0.8137** sobre la prueba real; con mini-lotes de 4 096 filas, 0.8146; scikit-learn con los mismos datos: 0.8146. Con el umbral que maximiza F1 (0.28) el modelo detecta el 76 % de los fallecimientos.

## Resultados del Entregable 2

| Nodos | Tiempo de 100 épocas en Docker (mediana de 5) | Speedup | Pérdida final |
|---|---|---|---|
| 1 | 2058 ms | 1.00× | 0.450189 |
| 2 | 1162 ms | 1.77× | 0.450189 |
| 3 | 1005 ms | 2.05× | 0.450189 |

- El entrenamiento distribuido da **el mismo modelo** que el local (prueba `TestClusterIgualALocal`).
- Si un nodo se cae, su rango se reasigna a otro y el entrenamiento termina (prueba `TestClusterReasignaNodoCaido`).
- Postman (newman) en Docker: 25 peticiones y 77 pruebas, todas en verde.
- `/predecir` responde el 100 % de las peticiones en menos de 100 ms (p99 ≈ 4.5 ms con 20 clientes concurrentes en Docker, `bench/latencia`).

## Resultados de la entrega final (TB2)

**Pregunta de impacto social.** Con el modelo de referencia en Docker (1 500 épocas, 3 nodos, pérdida 0.4457, AUC 0.8143)
aplicado a los **28 644 pacientes reales** de prueba (7 574 fallecidos, 26.4 %):

| Resultado | Valor |
|---|---|
| Pacientes priorizados (riesgo ≥ umbral 0.27, el que maximiza F1) | 12 195 (42.6 %) |
| Fallecidos que el modelo habría detectado | **5 900 de 7 574 (77.9 %)** |
| Precisión entre los priorizados | 48.4 % |
| Escenario «todos los ≥ 60 años con 3 dosis previas de Pfizer» (12 426 pacientes cambian) | fallecimientos esperados **7 456 → 3 701**: 3 755 evitables (−50.4 %) |

| Dosis previas al ingreso | Pacientes | Mortalidad real | Riesgo medio predicho |
|---|---|---|---|
| 0 | 23 913 | 30 % | 29 % |
| 1 | 881 | 16 % | 14 % |
| 2 | 2 530 | 10 % | 11 % |
| 3+ | 1 320 | 6 % | 6 % |

Respuesta: la edad y la vacunación previa son los factores que más separan el riesgo; priorizar camas UCI y oxígeno con el
modelo cubre casi 8 de cada 10 fallecimientos atendiendo a 4 de cada 10 pacientes, y focalizar refuerzos en los mayores de
60 es donde más fallecimientos se evitarían. El simulador estima una **asociación** observada en los datos del MINSA, no un
efecto causal.

**Evaluación experimental.**

- Pruebas de Go: `go test ./...` en verde (hub de WebSocket con cliente lento, token y origen del WebSocket, CORS, límite
  de login, impacto y simulador, reconexión del clúster tras un cierre por inactividad).
- Postman (newman) en Docker: 37 peticiones y 112 pruebas, todas en verde.
- **Nodo caído durante el entrenamiento** (`docker compose stop nodo2` a mitad de 1 500 épocas): la interfaz marca el nodo
  caído, sus rangos se reasignan (1 215 reasignaciones) y el entrenamiento termina en 24.7 s con la misma pérdida
  (16.2 s sin fallos).
- Errores encontrados y corregidos en esta etapa: la API conservaba la conexión a un nodo que la había cerrado por
  inactividad (ahora reconecta y reintenta una vez), y la conexión a un nodo caído bloqueaba a los sanos (155 s → 24.7 s).

## Estructura del repositorio

```
python/      limpieza.py · aumento.py · validar_sklearn.py · graficos.py · requirements.txt
comun/       datos.go (Parte A) · modelo.go (Parte B) · protocolo.go · cluster.go · nodo.go · recursos.go · *_test.go
cargador/    entrenador/   nodo/   lanzador/       programas (main.go)
api/         main.go · handlers.go · seguridad.go · store.go · metricas.go · hub.go · logs.go · impacto.go · openapi.yaml · *_test.go
web/         interfaz React: src/App.tsx · api.ts · sesion.tsx · tiempoReal.tsx · comunes.tsx · paginas/ · estilos.css
ui/          main.go (sirve la SPA y hace de proxy de /api y /ws)
bench/       run_bench.ps1 · analyze.py · run_cluster.ps1 · latencia/ · resultados
postman/     TB2.postman_collection.json · tb2.postman_environment.json · PC4.postman_collection.json · local.postman_environment.json
data/        raw/TB_HOSP_VAC_FALLECIDOS.csv · train_1M.csv · test.csv · codebook.json · modelo.json · muestra_1000.csv
docs/        PARTICIPACION-PC4.md · PARTICIPACION-TB2.md · img/
Dockerfile · Dockerfile.ui · docker-compose.yml · .env.example
```

## Flujo de trabajo (GitFlow)

`main` (versión estable de cada entregable) ← `develop` (integración) ← `feature/*` (una rama por funcionalidad, con pull
request). Seguimiento de tareas en el tablero Kanban del repositorio: https://github.com/users/NostalgiaBits/projects/1
(hitos PC3, PC4 y TB2). Versiones publicadas: releases `pc3`, `pc4` y `tb2`.
