#!/usr/bin/env bash
# Deploy automático da loja no servidor (/opt/oticas-site), chamado pelo webhook do GitHub (push na main).
# Atualiza o código e roda o deploy sem queda (deploy/deploy-zero-downtime.sh). Um deploy por vez (flock).
# Tudo dentro de main(): o bash lê a função inteira antes de rodar, então o git pull que troca este
# próprio arquivo não quebra a execução em andamento.

main() {
  set -uo pipefail
  local dir="/opt/oticas-site"
  local log="/var/log/oticas-deploy.log"

  ts() { TZ=America/Sao_Paulo date '+%Y-%m-%d %H:%M:%S %z'; }
  say() { echo "[$(ts)] [oticas-deploy] [webhook] $*" >> "$log"; }

  exec 9>/run/oticas-deploy.lock
  if ! flock -w 900 9; then
    say "outro deploy em andamento há mais de 15 min; este push não foi aplicado"
    return 1
  fi

  cd "$dir" || { say "ERRO: pasta $dir não existe"; return 1; }
  if ! git pull --ff-only origin main >> "$log" 2>&1; then
    say "ERRO: git pull falhou (alteração local no servidor?); versão no ar continua intacta"
    return 1
  fi
  # Push novo na main desfaz a fixação feita pelo rollback.sh
  rm -f "$dir/runtime/rollback-pin"
  SITE_DEPLOY_LOCKED=1 bash "$dir/deploy/deploy-zero-downtime.sh"
}

main "$@"
exit $?
