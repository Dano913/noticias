# Testing Strategy — Noticias

## 1. Document information
- Project: Noticias (`noticias`)
- Date: 2026-12-22
- Status: In Review (MVP)

## 2. Scope and risk
- **Critical flows**: creación/edición/borrado de datos, filtros/rachas, merge de estados y sincronización cifrada.
- **Out of scope (actual)**: E2E con navegador real, sync real en CI (requiere Tailscale/servicio).

## 3. Test levels
- **Unit tests (Node `node:test`)**: lógica pura incluyendo parser RSS/Atom y `sightRef` (`tests/noticias_logic.test.mjs`), y cliente de sync/cifrado (`tests/sync.test.mjs`).
- **Assets/build tests**: referencias de `index.html`, manifest/iconos, precache de `sw.js` y `package.json` sin dependencias.
- **Lint**: `node --check` sobre `src/*.js`, `sw.js` y `scripts/build.mjs`.
- **Build**: `node scripts/build.mjs` valida archivos/manifest/sw y copia a `dist/`.
- **Evidencia 2026-12-22**: `npm test` → **18 passed**; `npm run lint` exit 0; `npm run build` OK; `./pos project verify noticias` PASS.

## 4. Quality gates
Configurados en `.pos-quality.json` y ejecutables con `./pos project verify noticias`:

| Gate | Command | Evidence 2026-12-22 |
|---|---|---|
| test | `npm test` | 18 passed |
| lint | `npm run lint` | exit 0 |
| build | `npm run build` | OK (`dist/`) |

## 5. Execution
```bash
cd ~/Documentos/GitHub/noticias
npm test
npm run lint
npm run build
cd ~/personal-os-engineering
./pos project verify noticias
```

## 6. Test data and environments
- Tests puros sin red ni navegador; el cliente API simula `fetch` con respuestas controladas.
- WebCrypto disponible en Node ≥ 20 y navegadores modernos.
- Limitación: sin prueba manual en navegador ni E2E con el servicio real en CI.

## 7. Defects and follow-up
- Severidad: bloqueante si falla gate; alta si corrompe estado o sync; media si UI/UX.
- Pendiente: validación manual en navegador/PWA, E2E con sync real y ampliación de tests cuando se definan requisitos.
