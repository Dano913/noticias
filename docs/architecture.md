# Architecture Specification — Noticias

## 1. Document information
- Project: Noticias (`noticias`)
- Version: 0.2
- Date: 2026-12-31
- Status: Revisión de publicación
- Author: OpenCode (TASK-051)

## 2. Overview
- **Estilo**: PWA estática, JavaScript vanilla con ES modules, sin framework ni dependencias externas.
- **Componentes**:
  - `index.html`: estructura accesible y responsive (tema oscuro Personal OS).
  - `src/logic.js`: lógica pura (estado, validación, filtros/rachas, merge) testeable en Node.
  - `src/sync.js`: cliente de sync Personal OS (pairing, API versionada, AES-GCM/PBKDF2, `sessionStorage`).
  - `src/app.js`: UI/DOM, persistencia en `localStorage`, eventos y sincronización manual.
  - `manifest.webmanifest`, `sw.js`, `icons/`: PWA instalable y caché offline.
  - `scripts/build.mjs`: validación de assets y copia reproducible a `dist/`.
- **Datos**: `localStorage` (`noticias_app_v1`); escrituras transaccionales desde UI (persistir antes de actualizar la vista) y avisos visibles ante errores de lectura/escritura; modelo: items (id, title, source, url, date, summary, sightRef, tags, read, createdAt, updatedAt).
- **Edición**: formulario inline por noticia, respaldado por `updateItem`; si el guardado falla, el editor permanece abierto para reintentar.
- **Ingesta RSS/Atom**: `parseFeed` (parser XML puro RSS/Atom) e `importFeedItems` con deduplicación; UI permite URL (con limitación CORS) o pegar XML.
- **Catálogo y digest**: `config/news-sources.json` es la fuente compartida de feeds de la PWA y `scripts/daily_digest.py`. El job de Python (stdlib) obtiene RSS/Atom, filtra publicaciones de las últimas 48 horas, deduplica títulos/URLs y genera 1–2 titulares por ámbito. La unidad systemd vive en el repositorio Personal OS Engineering y `run_host_job.py` envía stdout a Telegram.
- **Sync**: `POST /auth/pair` (código de un solo uso) → token de dispositivo en `sessionStorage`; `GET/PUT /sync/noticias` con payload cifrado AES-GCM 256 + PBKDF2 (sobre `pos-sync` v1, `schemaVersion: 1`), `baseVersion` y merge determinista.
- **Despliegue**: build estático en `dist/`; publicado en GitHub Pages `https://dano913.github.io/noticias/` desde rama `gh-pages` (`scripts/publicar.sh`); repo `Dano913/noticias`.

## 3. Data and security
- Estado local normalizado (`normalizeState`) y guardado en `localStorage`; export/backup vía sync cifrado.
- Token de dispositivo y frase de cifrado solo en `sessionStorage` (se borran al cerrar la pestaña); nunca en `localStorage`.
- Payloads cifrados en cliente; el servidor es opaco y valida scopes/versiones con auditoría.
- Sin secretos en Git; sin dependencias de terceros en runtime.
- Riesgos residuales: XSS en la página mientras la sesión está abierta; falta validación manual en navegador; CORS puede impedir descargas de feeds desde la PWA. La entrega Telegram se verificó el 2026-12-31; la disponibilidad diaria depende del host y de la conectividad.

## 4. Quality attributes
| Attribute | Approach | Verification |
|---|---|---|
| Mantenibilidad | Módulos puros + app delgada; sin dependencias | `npm run lint` (`node --check`), `npm test` |
| Fiabilidad | Normalización tolerante y merge determinista | Tests unitarios |
| Seguridad | AES-GCM en cliente + sessionStorage + Tailscale HTTPS | Tests de cifrado/API |
| Rendimiento | Estático ligero, precache PWA | `npm run build` y assets test |

## 5. Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Requisitos funcionales definitivos abiertos (spec 22.3) | Medio | MVP acotado y reversible; iterar con requisitos |
| Sin remoto/despliegue aún | Bajo | Build reproducible en `dist/`; publicar cuando se cree remoto |
| Token/frase se pierden al cerrar pestaña | Bajo/Medio | Reemparejar o valorar persistencia opcional futura |

## 6. Change history
| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Arquitectura MVP (TASK-051) | Pendiente |
