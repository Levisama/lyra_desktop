# Lyra

Asistente de escritorio para Linux/XFCE impulsado por OpenCode.

## Estado Fase 0 (en progreso)

- [x] Repo local inicializado
- [x] Cliente Node.js para OpenCode API (`apps/daemon/src/opencode-client.js`)
- [x] Validación API: `/api/info`, `/api/model`, `/api/session`, `/api/session/:id/prompt`
- [ ] Dependencias de sistema para Tauri (requiere sudo)
- [ ] Rust toolchain estable (`rustup default stable`)
- [ ] Overlay Tauri + JS
- [ ] Atajo `Super+A` / `lyra-toggle`

## Validar OpenCode API

```bash
node apps/daemon/src/check-opencode.js
```

## Bloqueadores actuales

Instalar dependencias de sistema (requiere contraseña sudo):

```bash
sudo apt-get update && sudo apt-get install -y \
  build-essential curl wget file libssl-dev libayatana-appindicator3-dev \
  librsvg2-dev libwebkit2gtk-4.1-dev libxdo-dev pkg-config libgtk-3-dev
```

Configurar Rust estable:

```bash
~/.cargo/bin/rustup default stable
```
