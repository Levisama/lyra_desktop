# Arquitectura de Lyra

## Visión general

Lyra es un asistente de escritorio para Linux/XFCE que usa **OpenCode** como motor de agente.  
La arquitectura separa la **UI de escritorio**, un **daemon local** y el **servicio OpenCode**.

```text
┌──────────────────────────────┐
│ Usuario (XFCE)               │
│ Super+A / interacción UI     │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ lyra-toggle (bash)           │
│ wmctrl/xdotool + launch      │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ Lyra Desktop (Tauri + JS)    │
│ - Overlay macOS dark         │
│ - Chat/input/estado          │
│ - Minimizar/cerrar/max       │
└──────────────┬───────────────┘
               │ HTTP localhost:8787
               ▼
┌──────────────────────────────┐
│ Lyra Daemon (Node.js)        │
│ - /health /session /prompt   │
│ - Cliente OpenCode           │
│ - Espera respuesta asistente │
└──────────────┬───────────────┘
               │ HTTP local OpenCode
               ▼
┌──────────────────────────────┐
│ OpenCode serve --service     │
│ - Sesiones, modelos, prompt  │
│ - Auth local service.json    │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ Modelos/proveedores          │
│ configurados en OpenCode     │
└──────────────────────────────┘
```

## Componentes

### 1. Desktop UI (`apps/desktop`)

- **Stack**: Tauri v2 + Vite + JavaScript vanilla + CSS.
- **Responsabilidades**:
  - Renderizar overlay y chat.
  - Capturar input del usuario.
  - Mostrar estado/modelo.
  - Minimizar/cerrar/maximizar.
  - Llamar al daemon local.
- **Integración nativa**: Tauri provee ventana, permisos, empaquetado y binario.

### 2. Daemon (`apps/daemon`)

- **Stack**: Node.js ESM.
- **Responsabilidades**:
  - Exponer API local para la UI.
  - Resolver URL/auth de OpenCode desde `~/.config/opencode/service.json` o `opencode api`.
  - Crear sesiones y enviar prompts.
  - Esperar respuesta del asistente consultando mensajes de sesión.
  - Filtrar razonamiento interno y devolver solo texto de respuesta.
  - Filtrar razonamiento interno y devolver solo texto de respuesta.
  - Aplicar fallback de modelos y registrar eventos/métricas en SQLite.
- **Endpoints**:
  - `GET /health` — estado de OpenCode y daemon.
  - `GET /models` / `POST /model` — catálogo y selección de modelo.
  - `POST /session` — crea/reusa sesión de trabajo.
  - `POST /prompt` — envía texto y retorna respuesta (con fallback).
  - `GET /stats` / `POST /feedback` — métricas y feedback local.

### 3. OpenCode Service

- **Rol**: motor de agente, modelos, herramientas, sesiones.
- **Consumo**: API HTTP local autenticada.
- **Persistencia**: OpenCode mantiene su propia DB (`~/.local/share/opencode/opencode.db`).

### 4. Integración de sistema

- **`lyra-toggle`**: script bash para Super+A; usa `wmctrl`/`xdotool`.
- **systemd user service**: mantiene `lyra-daemon` activo.
- **Binario compilado**: reduce latencia de arranque frente a `tauri dev`.

## Decisiones de diseño

- **JS-first**: la mayor parte de la lógica está en JavaScript (UI + daemon).
- **Tauri como shell delgado**: ventana nativa ligera, sin coste de Electron.
- **Daemon separado**: desacopla UI de la orquestación OpenCode y simplifica pruebas.
- **Residente/minimizable**: optimiza UX para atajo global.
- **Sin razonamiento visible**: el daemon filtra partes `reasoning` y entrega texto final.

## Seguridad

- Daemon enlazado a `127.0.0.1`.
- Credenciales de OpenCode leídas localmente, no hardcodeadas en repo.
- Repositorio debe excluir artefactos, logs y secretos.
- Acciones sensibles deben pasar por confirmación en futuras fases.

## Limitaciones actuales (Fase 0)

- Sin streaming token-a-token en UI (espera respuesta final).
- Sin selector visual avanzado de modelos/fallback automático completo.
- Sin persistencia propia rica de métricas/feedback (solo base mínima).
- Sin empaquetado instalador final; build debug/binario local.
