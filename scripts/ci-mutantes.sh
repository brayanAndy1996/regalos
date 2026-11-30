#!/usr/bin/env bash
# CI 2 · cobertura y mutantes de verdad en cada paquete con stryker.config.mjs (specs A).
# Uso: scripts/ci-mutantes.sh [base]   (base = commit contra el que se mide «lo que cambió»; vacío = todo)
# Sale con error si: no hay ninguna configuración de Stryker (la guarda vieja decía «omitido»),
# falla la cobertura de un paquete, Stryker queda bajo `break`, o Stryker no llegó a calcular el puntaje.
set -euo pipefail

base="${1:-}"
raiz="$(git rev-parse --show-toplevel)"
cd "$raiz"

mapfile -t configs < <(ls packages/*/stryker.config.mjs apps/*/stryker.config.mjs 2>/dev/null || true)
if [ "${#configs[@]}" -eq 0 ]; then
  echo "::error::No hay ningún stryker.config.mjs: el job de mutantes no tiene nada que comprobar."
  exit 1
fi

# Cambios que obligan a correr todos los paquetes: el propio CI, los usuarios de Postgres, dependencias y config compartida.
todo=0
if [ -z "$base" ] || ! git cat-file -e "$base" 2>/dev/null || echo "$base" | grep -qE '^0+$'; then
  todo=1
  echo "Sin base fiable: se corren todos los paquetes."
elif git diff --name-only "$base" HEAD | grep -qE '^(\.github/workflows/ci-completo\.yml|scripts/ci-mutantes\.sh|infra/postgres/|pnpm-lock\.yaml|turbo\.json|package\.json|packages/config/)'; then
  todo=1
  echo "Cambió el CI, la infraestructura o la configuración compartida: se corren todos los paquetes."
fi

esperados=()
corridos=()
for cfg in "${configs[@]}"; do
  dir="$(dirname "$cfg")"
  if [ "$todo" -eq 1 ] || [ -n "$(git diff --name-only "$base" HEAD -- "$dir")" ]; then
    esperados+=("$dir")
  else
    echo "Sin cambios en $dir: se omite (incremental)."
  fi
done

for dir in "${esperados[@]}"; do
  nombre="$(node -p "require('./$dir/package.json').name")"
  echo "::group::Cobertura de $nombre"
  pnpm --filter "$nombre" run cobertura
  echo "::endgroup::"
  echo "::group::Mutantes de $nombre"
  registro="$(mktemp)"
  pnpm --filter "$nombre" run mutantes 2>&1 | tee "$registro"   # pipefail: el umbral `break` de Stryker corta aquí
  grep -qiE 'mutation score' "$registro" || { echo "::error::Stryker no calculó puntaje en $nombre."; exit 1; }
  echo "::endgroup::"
  corridos+=("$dir")
done

if [ "${#corridos[@]}" -ne "${#esperados[@]}" ]; then
  echo "::error::Había ${#esperados[@]} paquetes por comprobar y solo corrieron ${#corridos[@]}."
  exit 1
fi
echo "Mutantes comprobados en ${#corridos[@]} paquete(s) de ${#configs[@]} con configuración."
