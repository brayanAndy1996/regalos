#!/usr/bin/env bash
# CI 2 · cobertura y mutantes de verdad en cada paquete con stryker.config.mjs (specs A).
# Uso: scripts/ci-mutantes.sh [base] [--paquete <dir>] [--umbral <n>]
#   base       commit contra el que se mide «lo que cambió» (vacío = todo)
#   --paquete  corre solo ese paquete (p. ej. packages/db); cada job de la matriz de ci-completo.yml corre uno
#   --umbral   break de Stryker para esta corrida; solo para comprobar que el script sale en rojo (CA-20)
# Sale con error si: no hay ninguna configuración de Stryker (la guarda vieja decía «omitido»),
# falla la cobertura de un paquete, Stryker queda bajo `break`, o Stryker no llegó a calcular el puntaje.
set -euo pipefail

base="${1:-}"
case "$base" in --*) echo "::error::Falta la base (usa «» para «todo»)."; exit 2 ;; esac
if [ "$#" -gt 0 ]; then shift; fi
solo=""
umbral=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --paquete) solo="${2:?--paquete necesita un directorio}"; shift 2 ;;
    --umbral) umbral="${2:?--umbral necesita un número entero}"; shift 2 ;;
    *) echo "::error::Argumento desconocido: $1"; exit 2 ;;
  esac
done
if [ -n "$umbral" ] && ! [[ "$umbral" =~ ^[0-9]+$ ]]; then
  echo "::error::--umbral debe ser un número entero."; exit 2
fi

raiz="$(git rev-parse --show-toplevel)"
cd "$raiz"

mapfile -t configs < <(ls packages/*/stryker.config.mjs apps/*/stryker.config.mjs 2>/dev/null || true)
if [ -n "$solo" ]; then
  [ -f "$solo/stryker.config.mjs" ] || { echo "::error::$solo no tiene stryker.config.mjs."; exit 1; }
  configs=("$solo/stryker.config.mjs")
fi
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

# Con --umbral, Stryker corre con un config temporal que hereda el del paquete y solo cambia `break`.
tmp_cfg=""
registro=""
trap '[ -z "$tmp_cfg" ] || rm -f "$tmp_cfg"; [ -z "$registro" ] || rm -f "$registro"' EXIT

for dir in "${esperados[@]}"; do
  nombre="$(node -p "require('./$dir/package.json').name")"
  echo "::group::Cobertura de $nombre"
  pnpm --filter "$nombre" run cobertura
  echo "::endgroup::"
  echo "::group::Mutantes de $nombre"
  registro="$(mktemp)"
  if [ -n "$umbral" ]; then
    tmp_cfg="$dir/stryker.umbral-tmp.config.mjs"
    printf "import base from './stryker.config.mjs';\nexport default { ...base, thresholds: { ...base.thresholds, break: %s } };\n" "$umbral" > "$tmp_cfg"
    echo "Umbral de esta corrida (break): $umbral"
    pnpm --filter "$nombre" exec stryker run stryker.umbral-tmp.config.mjs 2>&1 | tee "$registro"   # pipefail: el umbral corta aquí
  else
    pnpm --filter "$nombre" run mutantes 2>&1 | tee "$registro"   # pipefail: el umbral `break` de Stryker corta aquí
  fi
  grep -qiE 'mutation score' "$registro" || { echo "::error::Stryker no calculó puntaje en $nombre."; exit 1; }
  echo "::endgroup::"
  corridos+=("$dir")
done

if [ "${#corridos[@]}" -ne "${#esperados[@]}" ]; then
  echo "::error::Había ${#esperados[@]} paquetes por comprobar y solo corrieron ${#corridos[@]}."
  exit 1
fi
echo "Mutantes comprobados en ${#corridos[@]} paquete(s) de ${#configs[@]} con configuración."
