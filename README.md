# Regalos

Plataforma de regalos: API (NestJS), worker (pg-boss), panel y marketplace (Next.js) sobre Postgres. Todo el entorno de desarrollo arranca con un solo comando y **sin credenciales externas**.

## Windows (recomendado: Docker Desktop con WSL2)

### Requisitos

1. **WSL2 con Ubuntu**: en PowerShell como administrador, `wsl --install -d Ubuntu`, y reinicia.
2. **Docker Desktop** con la opción «Use the WSL 2 based engine» activa y la integración con Ubuntu marcada (Settings > Resources > WSL integration).
3. Dentro de Ubuntu: **Git**, **Node 26** (por ejemplo con [nvm](https://github.com/nvm-sh/nvm): `nvm install 26`) y **pnpm** (`corepack enable`; si tu Node no trae corepack, `npm install -g pnpm@10.28.0`).
4. Si usas Claude Code en Windows nativo (fuera de WSL), instala **Git for Windows** y usa **Git Bash**: los hooks y los comandos Bash del proyecto lo requieren.

### Pasos

Abre la terminal de **Ubuntu** y trabaja en el sistema de archivos de WSL (`~/`), **no** en `C:\` (`/mnt/c`): es mucho más rápido y evita problemas de finales de línea.

```bash
cd ~
git clone <URL-del-repositorio> regalos
cd regalos
pnpm install
pnpm dev:docker
```

La primera vez construye las imágenes (unos minutos); las siguientes son mucho más rápidas. Deja la terminal abierta: muestra los registros. Para volver a usarla, Ctrl+C.

### URLs

| Servicio | URL |
|---|---|
| API (salud) | http://localhost:3000/api/salud |
| Panel | http://localhost:3001 |
| Marketplace | http://localhost:3002 |
| Postgres | `localhost:5432` (usuario `regalos`, clave `regalos_dev`, base `regalos`; solo desarrollo) |

Panel y marketplace deben mostrar «Sistema en línea».

### Detener y limpiar

```bash
pnpm dev:docker:bajar     # detiene y borra los contenedores (conserva la base de datos)
pnpm dev:docker:limpiar   # además borra el volumen de Postgres (base vacía)
```

### Problemas comunes

- **`port is already allocated` / `address already in use`**: otro programa usa el 3000, 3001, 3002 o 5432. Ciérralo, o cambia el puerto copiando `.env.example` a `.env` y editando `API_PUERTO`, `PANEL_PUERTO`, `MARKETPLACE_PUERTO` o `POSTGRES_PUERTO`.
- **`Cannot connect to the Docker daemon`**: Docker Desktop está apagado. Ábrelo y espera a que diga «Engine running».
- **`docker: command not found` en Ubuntu**: activa la integración de Docker Desktop con tu distribución (Settings > Resources > WSL integration).
- **WSL no instalado o desactualizado**: `wsl --install` y `wsl --update` en PowerShell; verifica que Ubuntu use la versión 2 con `wsl -l -v`.
- **Errores `\r: command not found`**: clonaste con finales de línea CRLF. El repositorio incluye `.gitattributes` que fuerza LF; vuelve a clonar dentro de WSL.

## macOS y Linux

Requisitos: Docker (Docker Desktop en macOS; Docker Engine con el plugin `compose` en Linux), Git, Node 26 y pnpm 10.

```bash
git clone <URL-del-repositorio> regalos
cd regalos
pnpm install
pnpm dev:docker
```

Las URLs y los comandos para detener y limpiar son los mismos de arriba. En Linux, tu usuario debe poder usar Docker sin `sudo` (`sudo usermod -aG docker $USER` y volver a iniciar sesión).

## Variables de entorno

No hace falta ningún `.env`: todo tiene valores por defecto de desarrollo. `.env.example` documenta las variables opcionales.
