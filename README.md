# Lyra Desktop

Asistente de escritorio para Linux (XFCE) impulsado por **OpenCode**.  
Lyra ofrece un overlay rápido, residente y con estética macOS oscura para hacer consultas y tareas del sistema mediante texto.

## Características

- **Overlay de escritorio** con activación global `Super+A`.
- **Integración con OpenCode** por API local (`/api/session`, `/api/session/:id/prompt`, `/api/model`).
- **Daemon Lyra** en Node.js para orquestación y comunicación con OpenCode.
- **Fallback de modelos**: selector manual y cambio automático ante límites/errores.
- **Persistencia local Lyra**: SQLite (`~/.local/share/lyra/lyra.db`) para sesiones, métricas, eventos de modelo y feedback.
- **Modo residente**: minimizar/ocultar y reapertura rápida.
- **Binario compilado Tauri** para arranque rápido (fallback a `tauri dev`).
- **Servicio systemd de usuario** para el daemon (`lyra-daemon.service`).
- **UI estilo macOS oscuro** (traffic lights, SF fonts, burbujas tipo chat).

## Estructura del proyecto

```text
lyra/
├── apps/
│   ├── daemon/                  # Daemon Node.js (API local para la UI)
│   │   └── src/
│   │       ├── index.js         # HTTP API: /health, /session, /prompt, /models, /model, /stats, /feedback
│   │       ├── opencode-client.js
│   │       ├── store.js         # Persistencia SQLite local
│   │       └── check-opencode.js
│   └── desktop/                 # App Tauri + Vite + JS
│       ├── src/                 # Frontend (UI)
│       └── src-tauri/           # Shell Tauri/Rust
├── system/
│   ├── scripts/lyra-toggle      # Toggle Super+A
│   └── systemd/lyra-daemon.service
├── ARCHITECTURE.md
├── WORKFLOWS.md
└── README.md
```

## Requisitos

- Linux (probado en Ubuntu + XFCE/X11)
- Node.js 22+
- Rust stable + Cargo
- Dependencias Tauri Linux (WebKitGTK, build-essential, etc.)
- OpenCode v2 instalado y funcionando (`opencode serve --service`)

## Instalación / desarrollo

### 1) Daemon

```bash
cd ~/Projects/lyra
node apps/daemon/src/check-opencode.js
```

Servicio systemd de usuario:

```bash
mkdir -p ~/.config/systemd/user
cp system/systemd/lyra-daemon.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now lyra-daemon.service
systemctl --user status lyra-daemon.service --no-pager
```

### 2) Desktop (desarrollo)

```bash
cd ~/Projects/lyra/apps/desktop
npm install
npm run tauri dev
```

### 3) Build binario (recomendado)

```bash
cd ~/Projects/lyra/apps/desktop
npm run tauri build -- --debug --no-bundle
```

Binario generado:

```text
apps/desktop/src-tauri/target/debug/lyra-desktop
```

## Atajo Super+A

El script `system/scripts/lyra-toggle`:

- Si Lyra está abierta: activa/minimiza según estado.
- Si no está abierta: levanta daemon si hace falta y lanza binario (o fallback `tauri dev`).

Instalación:

```bash
mkdir -p ~/.local/bin
ln -sf ~/Projects/lyra/system/scripts/lyra-toggle ~/.local/bin/lyra-toggle
```

Configurar en XFCE:

```bash
xfconf-query -c xfce4-keyboard-shortcuts \
  -p "/commands/custom/<Super>a" \
  -n -t string -s "/home/levi/.local/bin/lyra-toggle"
```

## Uso

- `Super+A`: mostrar/ocultar Lyra.
- `Esc`: minimizar.
- Botón rojo: cerrar ventana.
- Botón amarillo: minimizar.
- Botón verde: maximizar/restaurar.
- `Enter`: enviar mensaje.
- `Shift+Enter`: salto de línea.

## Notas de seguridad

- El daemon escucha en `127.0.0.1:8787`.
- OpenCode se consume desde API local; la autenticación se toma de `~/.config/opencode/service.json`.
- No se deben exponer tokens/secretos en logs o repositorio.

## Estado

Proyecto en **Fase 0 / MVP inicial**: validación OpenCode, overlay Tauri, daemon, toggle Super+A, servicio systemd y build binario funcional.
