# Workflows de Lyra

## 1. Arranque del sistema / sesión

```text
Login XFCE
  -> systemd --user inicia lyra-daemon.service
  -> lyra-daemon escucha en 127.0.0.1:8787
  -> OpenCode service disponible (opencode serve --service)
```

**Resultado:** el backend de Lyra está listo antes de abrir la UI.

## 2. Activación por atajo Super+A

```text
Usuario pulsa Super+A
  -> XFCE ejecuta lyra-toggle
  -> ¿Existe ventana Lyra?
      Sí: activa/minimiza según foco
      No: verifica daemon
          -> si falta, intenta systemctl --user start lyra-daemon
          -> lanza binario debug/release
          -> fallback: npm run tauri dev
```

**Resultado:** apertura rápida cuando hay binario y daemon activo.

## 3. Consulta de usuario

```text
Usuario escribe mensaje en Lyra UI
  -> Frontend POST /prompt al daemon (127.0.0.1:8787)
  -> Daemon obtiene mensajes previos (beforeIds)
  -> Daemon POST /api/session/{id}/prompt a OpenCode
  -> Daemon hace polling de /api/session/{id}/message
  -> Detecta mensaje assistant nuevo por ID
  -> Extrae solo partes type="text"
  -> Devuelve respuesta a la UI
  -> UI renderiza burbuja del asistente
```

**Resultado:** respuesta visible sin razonamiento interno.

## 4. Minimizar / cerrar / maximizar

- **Esc / botón amarillo**: minimiza ventana.
- **Botón verde**: maximiza/restaura.
- **Botón rojo**: cierra ventana completamente.
- **Super+A**: vuelve a abrir/activar; con binario compilado el arranque es rápido.

## 5. Desarrollo local

```text
Editar código
  -> si es frontend/daemon: cambios rápidos
  -> si es src-tauri/capabilities/config: rebuild necesario
  -> npm run tauri build -- --debug --no-bundle
  -> cerrar Lyra
  -> Super+A abre nuevo binario
```

## 6. Actualización y publicación

```text
git status
  -> git add
  -> git commit
  -> git push origin dev/main
```

Checklist antes de push:
- No incluir tokens, `.env`, secretos.
- No incluir `node_modules`, `target`, `dist` innecesarios.
- Actualizar README/ARCHITECTURE/WORKFLOWS si cambia el flujo.
- Verificar `curl http://127.0.0.1:8787/health`.

## 7. Diagnóstico rápido

### Daemon
```bash
systemctl --user status lyra-daemon.service --no-pager
curl -s http://127.0.0.1:8787/health
journalctl --user -u lyra-daemon.service -n 50 --no-pager
```

### Toggle / atajo
```bash
/home/levi/.local/bin/lyra-toggle
tail -n 30 /tmp/lyra-toggle.log
```

### Desktop
```bash
cd ~/Projects/lyra/apps/desktop
npm run tauri dev
```
