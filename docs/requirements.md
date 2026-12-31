# Requirements Specification — Noticias

## 1. Document information
- Project: Noticias (`noticias`)
- Version: 0.2
- Date: 2026-12-31
- Status: Revisión de publicación
- Prepared by: OpenCode (TASK-051, Personal OS Engineering)

## 2. Purpose and context
- **Problem / purpose**: Bandeja personal de noticias y acontecimientos macroeconómicos para Personal OS (MVP PWA con sync cifrado y relación con Sight).
- **Users**: uso personal de Daniel; app independiente dentro del ecosistema Personal OS.
- **Outcome**: MVP funcional, instalable como PWA, con datos locales y sincronización cifrada opcional con el servicio Personal OS.

## 3. Scope
### Included
- Añadir noticia con título obligatorio, fuente, enlace, fecha, etiquetas y resumen.
- Editar, marcar leída/no leída y borrar noticias.
- Buscar, filtrar por etiqueta/no leídas y ordenar.
- Persistencia local (`localStorage`), PWA offline y sync cifrado con pairing de un solo uso.
### Excluded / future
- Multiusuario, SSO OIDC/MFA y backend propio (se usa el servicio central de Personal OS).
- Integraciones automáticas con otras apps y funcionalidades fuera del MVP.

## 4. Functional requirements
| ID | Requirement | Priority | Acceptance criteria | Status |
|---|---|---|---|---|
| FR-001 | Añadir noticia con título obligatorio, fuente, enlace, fecha, etiquetas y resumen | Must | Validación y creación en estado local | Implementado; test unitario |
| FR-002 | Editar, marcar leída/no leída y borrar noticias | Must | Cambios reflejados en lista y estado | Implementado; edición manual y persistencia tras recarga verificadas el 2026-12-31 |
| FR-003 | Buscar, filtrar por etiqueta/no leídas y ordenar | Must | Lista filtrada y ordenada | Implementado; tests unitarios |
| FR-004 | Estadísticas de total, leídas, no leídas y etiquetas | Should | Pills actualizadas | Implementado; test unitario |
| FR-005 | Persistencia local en localStorage y export vía sync | Must | Recarga conserva datos; sync sube estado | Implementado; test unitario/estático |
| FR-006 | Sync cifrado Personal OS (pairing y versionado) | Must | Pairing, pull/merge/push con baseVersion | Implementado; tests de cifrado/API |
| FR-007 | PWA offline instalable | Should | Manifest, service worker y precache | Implementado; test de assets/build |
| FR-008 | Relación con Sight mediante referencia macro | Should | Campo `sightRef` visible en la noticia | Implementado; test unitario |
| FR-009 | Importar noticias desde RSS 2.0 o Atom | Should | Parser RSS/Atom (XML pegado o URL) con deduplicación y tag `rss` | Implementado; tests unitarios |
| FR-010 | Consultar un catálogo de feeds por ámbitos | Should | La PWA muestra feeds agrupados por economía, tecnología, política, ciencia y mundo; al importarlos aplica la etiqueta del ámbito | Implementado; verificación pendiente |
| FR-011 | Generar un digest diario para Telegram | Should | Un job del host reúne 1–2 titulares recientes por ámbito y los entrega a Telegram a las 08:00 Europe/Madrid | Implementado; timer activo y entrega HTTP 200 verificada |

## 5. Non-functional requirements
| ID | Category | Requirement | Verification method |
|---|---|---|---|
| NFR-001 | Maintainability | Sin dependencias externas; lógica pura separada de DOM | `npm run lint` (`node --check`) + `npm test` |
| NFR-002 | Quality | Suite de tests y build estático reproducibles | `npm test` (18 tests: lógica, RSS, cifrado/API sync, assets) y `npm run build` |
| NFR-003 | Security | Secretos/token/frase solo en `sessionStorage`; payload cifrado AES-GCM en cliente | Tests de cifrado/API + revisión de código |
| NFR-004 | Usability | Interfaz responsive, tema oscuro coherente con el ecosistema | Build/inspección estática; validación manual pendiente |
| NFR-005 | Reliability | Persistencia local resistente a JSON corrupto; merge determinista en sync | Tests unitarios de `normalizeState`/`mergeStates` |

## 6. Data requirements
- Entidades: items (id, title, source, url, date, summary, tags, read, createdAt, updatedAt).
- Persistencia local: `localStorage` (`noticias_app_v1`).
- Sync: app `noticias` en el servicio Personal OS (`schemaVersion: 1`), payload cifrado `pos-sync` v1 con `baseVersion` para conflictos.

## 7. Interfaces and integrations
- UI web estática en `index.html` + `src/app.js` (ES modules, sin build de framework).
- Servicio de sync: `https://cachyos-dano.taildff672.ts.net:11443` (Tailscale), endpoints `POST /auth/pair`, `GET/PUT /sync/noticias`.
- Emparejamiento: `./pos sync pair --device "..." --scope noticias`.

## 8. Acceptance and validation
- `npm test`, `npm run lint`, `npm run build` en verde y `./pos project verify noticias` PASS.
- Evidencia en `docs/testing-strategy.md` y TASK-051.
- Validación manual en navegador y despliegue remoto pendientes.

## 9. Constraints and assumptions
- Requisitos funcionales definitivos pendientes en la especificación maestra (22.3); este MVP fija un alcance mínimo razonable y reversible.
- Host local + Tailscale para sync; sin VPS ni coste externo.

## 10. Open questions
| ID | Question | Impact | Status |
|---|---|---|---|
| Q-001 | ¿Qué fuentes/ingesta automática o integración con Sight se priorizan? | Medio | Open |
| Q-002 | ¿Publicar en GitHub Pages con remoto nuevo? | Bajo | Resuelto: publicado en https://dano913.github.io/noticias/ |

## 11. Change history
| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | MVP inicial (scaffold + implementación + gates) | Pendiente |
| 0.2 | 2026-12-31 | Catálogo de feeds por ámbitos, edición de noticias y digest diario Telegram | Daniel |
