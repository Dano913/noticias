# Project Plan — Noticias

## 1. Document information
- Project: Noticias (`noticias`)
- Date: 2026-12-22
- Status: Iteración 0.2.0 revisada localmente; despliegue en curso

## Fase única — MVP (2026-12-22)
- [x] Scaffold, registro y perfil del proyecto (TASK-051).
- [x] Lógica pura, UI responsive, persistencia local y PWA offline.
- [x] Sync Personal OS con pairing de un solo uso, AES-GCM y conflictos.
- [x] Docs mínimas, gates (`test`, `lint`, `build`) y `pos project verify noticias` PASS.
- [x] Publicar en GitHub Pages: remoto `Dano913/noticias`, `main` y `gh-pages` publicados; URL https://dano913.github.io/noticias/ (Pages build OK, assets HTTP 200).
- [x] Parser RSS/Atom (XML pegado/URL) con deduplicación y referencia `sightRef`.
- [x] Catálogo RSS/Atom por ámbitos compartido con digest diario de Telegram.
- [x] Edición inline y guardado transaccional con errores visibles.


## 2. Risks and constraints
- Requisitos funcionales completos sin definir (spec 22.3): el MVP prioriza una base útil y extensible.
- El importador web de feeds depende de CORS; pegar el XML sigue disponible como alternativa.
- Sync depende de que el PC/Tailscale estén disponibles.

## 3. Traceability
- Framework: `TASK-051`, `projects/noticias.md`, `docs/architecture/sync-service.md`.
- Gates: `.pos-quality.json` (`test`, `lint`, `build`).
