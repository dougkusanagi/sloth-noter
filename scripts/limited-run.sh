#!/usr/bin/env bash
# Linux local builds and full-model tests. Never fall back to an unbounded run.
set -euo pipefail
if (( $# == 0 )); then
  echo 'Uso: bash scripts/limited-run.sh comando [argumentos...]' >&2
  exit 2
fi
if [[ ${SLOTH_LIMITED_RUN:-} == 1 ]]; then
  echo 'Já existe uma execução protegida. Chame o comando interno diretamente.' >&2
  exit 2
fi
: "${XDG_RUNTIME_DIR:?Sessão de usuário do Linux indisponível}"
export SLOTH_LIMITED_RUN=1 CARGO_BUILD_JOBS=1 CMAKE_BUILD_PARALLEL_LEVEL=1
export MAKEFLAGS=-j1 RAYON_NUM_THREADS=1 OMP_NUM_THREADS=1
export GRADLE_OPTS="${GRADLE_OPTS:-} -Dorg.gradle.daemon=false -Dorg.gradle.workers.max=1"

# Half of the CPU threads: the desktop stays responsive and short bursts, such as
# browser tests, are not throttled. Memory is the scarce resource and keeps its limits.
cpu_quota=$(( $(nproc) * 50 ))
(( cpu_quota >= 150 )) || cpu_quota=150

# The scope preserves cwd, environment and terminal. Lock before checking
# pressure, since a queued command can start much later than its submission.
exec systemd-run --user --scope --quiet --collect \
  -p MemoryHigh=3G -p MemoryMax=4G -p MemorySwapMax=0 \
  -p CPUQuota="${cpu_quota}%" -p IOWeight=20 -p OOMPolicy=kill \
  flock --exclusive "$XDG_RUNTIME_DIR/sloth-note-heavy.lock" bash -eu -c '
    group=/sys/fs/cgroup$(sed -n "s/^0:://p" /proc/self/cgroup)
    if [[ $(<"$group/memory.max") != 4294967296 ||
          $(<"$group/memory.high") != 3221225472 ||
          $(<"$group/memory.swap.max") != 0 ]]; then
      echo "O Linux não aplicou os limites de memória. Execução cancelada." >&2
      exit 1
    fi
    available=$(awk "/^MemAvailable:/ {print \$2}" /proc/meminfo)
    if (( available < 8*1024*1024 )) ||
       ! LC_ALL=C awk "/^full / { split(\$2,a,\"=\"); ok=(a[2]+0 < 1) } END {exit !ok}" /proc/pressure/memory; then
      echo "Pouca memória disponível ou pressão de memória alta. Execução cancelada." >&2
      exit 75
    fi
    exec "$@"
  ' limited-run "$@"
