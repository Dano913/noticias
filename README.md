# Noticias

Bandeja personal de noticias y acontecimientos macroeconómicos para Personal OS (MVP PWA con sync cifrado y relación con Sight).

## Características (MVP)
- PWA estática offline (manifest + service worker) con interfaz responsive en tema oscuro.
- Lógica pura testable y persistencia local en `localStorage`.
- Importación de noticias desde RSS/Atom (XML pegado o URL si CORS lo permite) y referencia para relacionar con Sight.
- Sincronización cifrada con el servicio Personal OS (pairing de un solo uso + API versionada + AES-GCM).

## Desarrollo y verificación
```bash
npm test
npm run lint
npm run build   # genera dist/
```
Sin dependencias externas (`npm install` no es necesario).

## Sincronización
```bash
cd ~/personal-os-engineering
./pos sync pair --device "PC Daniel" --scope noticias
```
Introduce el código en la app (sección Sincronización Personal OS), escribe la misma frase de cifrado que en el resto de apps y pulsa **Sincronizar ahora**.
El token y la frase viven solo en `sessionStorage` de esa pestaña.

## Documentación
- [Requisitos](docs/requirements.md)
- [Plan](docs/project-plan.md)
- [Arquitectura](docs/architecture.md)
- [Estrategia de pruebas](docs/testing-strategy.md)
- Decisions: `docs/decisions/`
- Perfil: `~/personal-os-engineering/projects/noticias.md`

## Estado
- MVP implementado, verificado y publicado en https://dano913.github.io/noticias/ (repo `Dano913/noticias`, ramas `main` y `gh-pages`, 2026-12-22).
