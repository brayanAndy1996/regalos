#!/usr/bin/env bash
# CI 2 · guarda de la matriz de mutantes (H-52). Falla si algún stryker.config.mjs de apps/* o packages/*
# no tiene su fila `paquete:` en el job `mutantes` de .github/workflows/ci-completo.yml, o si una fila
# apunta a un paquete sin configuración. Así no vuelve a salir un paquete de la matriz sin aviso.
# Uso: scripts/ci-matriz-mutantes.sh [flujo]   (por defecto .github/workflows/ci-completo.yml)
set -euo pipefail

raiz="$(git rev-parse --show-toplevel)"
cd "$raiz"
flujo="${1:-.github/workflows/ci-completo.yml}"
[ -f "$flujo" ] || { echo "::error::No existe $flujo."; exit 2; }

# Paquetes con configuración de Stryker (directorios).
mapfile -t configs < <({ ls packages/*/stryker.config.mjs apps/*/stryker.config.mjs 2>/dev/null || true; } | xargs -r -n1 dirname | sort)

# Filas de la matriz: solo dentro del job `mutantes` (desde su cabecera hasta el siguiente job de primer nivel).
# Las líneas comentadas (`# - { … paquete: … }`) no cuentan: una fila apagada no es una fila (H-52, T22f).
mapfile -t filas < <(awk '/^  mutantes:/{on=1; next} /^  [a-z-]+:$/{on=0} on' "$flujo" \
  | grep -vE '^[[:space:]]*#' | grep -oE 'paquete: [^,} ]+' | sed 's/^paquete: //' | sort)

if [ "${#filas[@]}" -eq 0 ]; then
  echo "::error::El job mutantes de $flujo no tiene filas con «paquete:»."; exit 1
fi
if [ "${#configs[@]}" -eq 0 ]; then
  echo "::error::No hay ningún stryker.config.mjs en apps/* ni packages/*."; exit 1
fi

declare -A enMatriz=() conConfig=()
for f in "${filas[@]}"; do enMatriz["$f"]=1; done
for d in "${configs[@]}"; do conConfig["$d"]=1; done

faltan=0
for d in "${configs[@]}"; do
  if [ -z "${enMatriz[$d]:-}" ]; then
    echo "::error::$d tiene stryker.config.mjs y no tiene fila «paquete: $d» en el job mutantes de $flujo."
    faltan=1
  fi
done
for f in "${filas[@]}"; do
  if [ -z "${conConfig[$f]:-}" ]; then
    echo "::error::La fila $f del job mutantes no tiene stryker.config.mjs."
    faltan=1
  fi
done
[ "$faltan" -eq 0 ] || exit 1

echo "Matriz de mutantes completa: ${#filas[@]} fila(s) para ${#configs[@]} paquete(s) con stryker.config.mjs."
