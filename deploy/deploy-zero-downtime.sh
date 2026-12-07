#!/usr/bin/env bash
# Deploy sem queda (blue/green) da loja em /opt/oticas-site. Mesmo modelo do CRM.
#
#   deploy-zero-downtime.sh                 build do commit atual (HEAD) e troca de cor
#   deploy-zero-downtime.sh --release <sha> sobe uma release já construída (usado pelo rollback.sh)
#
# Arquitetura: Cloudflare Tunnel -> :8080 oticas-site-proxy (nginx) -> oticas-site-app-blue (:8081) | oticas-site-app-green (:8082)
#   1. build isolado: docker build gera oticas-site-app:<sha> enquanto a cor ativa segue atendendo
#   2. banco: o schema.sql é aditivo e aplicado pela própria aplicação ao subir (as duas cores convivem)
#   3. a imagem vira oticas-site-app:<cor parada>, a cor sobe e precisa responder /api/health com o commit novo
#   4. proxy aponta para a cor nova (nginx -s reload, sem cortar conexões) e confere o /api/health pela porta do site
#      por até 15 s; se falhar, volta o proxy para a cor anterior (que ainda está no ar) e desliga a nova
#   5. a cor antiga recebe 10 s para terminar o que estava fazendo e é parada; ficam as 3 últimas releases
# Log em /var/log/oticas-deploy.log. Estado (não versionado) em /opt/oticas-site/runtime.

main() {
  set -uo pipefail
  local dir="${SITE_DIR:-/opt/oticas-site}"
  local log="${SITE_DEPLOY_LOG:-/var/log/oticas-deploy.log}"
  local runtime="$dir/runtime"
  local site_port="${SITE_PORT:-8080}"
  local keep_releases=3
  local health_timeout=180 switch_timeout=15 drain_seconds=10

  ts() { TZ=America/Sao_Paulo date '+%Y-%m-%d %H:%M:%S %z'; }
  say() { echo "[$(ts)] [oticas-deploy] [zero-downtime] $*" | tee -a "$log"; }
  port_of() { [ "$1" = "blue" ] && echo 8081 || echo 8082; }
  other() { [ "$1" = "blue" ] && echo green || echo blue; }
  compose() { docker compose -f "$dir/deploy/docker-compose.yml" "$@"; }
  running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]; }
  # /api/health respondendo 200 com o commit esperado.
  healthy() { curl -fsS -m 5 "http://127.0.0.1:$1/api/health" 2>/dev/null | grep -q "\"commit\":\"$2\""; }
  write_upstream() {
    mkdir -p "$runtime/proxy"
    printf 'set $site_upstream oticas-site-app-%s:3000;\n' "$1" > "$runtime/proxy/active.conf.tmp"
    mv -f "$runtime/proxy/active.conf.tmp" "$runtime/proxy/active.conf"
  }
  reload_proxy() { docker exec oticas-site-proxy nginx -t >/dev/null 2>&1 && docker exec oticas-site-proxy nginx -s reload >/dev/null 2>&1; }

  if [ "${SITE_DEPLOY_LOCKED:-0}" != "1" ]; then
    exec 9>/run/oticas-deploy.lock
    flock -n 9 || { say "outro deploy em andamento"; return 1; }
  fi
  cd "$dir" || { say "ERRO: pasta $dir não existe"; return 1; }
  mkdir -p "$runtime/proxy"

  local mode="build" sha version
  if [ "${1:-}" = "--release" ]; then
    mode="release"; sha="${2:-}"
    [ -n "$sha" ] || { say "ERRO: informe o sha da release"; return 1; }
    docker image inspect "oticas-site-app:$sha" >/dev/null 2>&1 || { say "ERRO: imagem oticas-site-app:$sha não existe"; return 1; }
    version="$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "oticas-site-app:$sha" | sed -n 's/^APP_VERSION=//p')"
  else
    sha="$(git rev-parse --short=9 HEAD)"
    version="$(git log -1 --format=%s HEAD | grep -oE '^v[0-9]+\.[0-9]+\.[0-9]+' || echo sem-versao)"
  fi

  local active idle
  active="$(cat "$runtime/active-color" 2>/dev/null || true)"
  [ "$active" = "blue" ] || [ "$active" = "green" ] || active=""
  idle="$( [ -n "$active" ] && other "$active" || echo blue )"
  local started=$SECONDS
  say "início: $version ($sha) na cor $idle; ativa: ${active:-nenhuma (primeira migração)}"

  # 1. Build isolado: a versão no ar não é tocada; falhou aqui, nada muda.
  if [ "$mode" = "build" ]; then
    if docker image inspect "oticas-site-app:$sha" >/dev/null 2>&1; then
      say "imagem oticas-site-app:$sha já existe; reaproveitando"
    elif ! docker build --build-arg "GIT_COMMIT=$sha" --build-arg "APP_VERSION=$version" -t "oticas-site-app:$sha" . >> "$log" 2>&1; then
      say "ERRO: build falhou; versão no ar continua intacta"; return 1
    fi
  fi

  # 2/3. Sobe a cor parada com a nova imagem e espera o /api/health dela (direto na porta da cor).
  docker tag "oticas-site-app:$sha" "oticas-site-app:$idle"
  if ! compose --profile "$idle" up -d --no-deps --force-recreate "app-$idle" >> "$log" 2>&1; then
    say "ERRO: não foi possível subir oticas-site-app-$idle"; return 1
  fi
  local waited=0
  until healthy "$(port_of "$idle")" "$sha"; do
    if [ "$waited" -ge "$health_timeout" ] || ! running "oticas-site-app-$idle"; then
      say "ERRO: oticas-site-app-$idle não respondeu /api/health com $sha em ${waited}s; desligando a cor nova, versão no ar intacta"
      docker logs --tail 30 "oticas-site-app-$idle" >> "$log" 2>&1
      compose --profile "$idle" stop "app-$idle" >> "$log" 2>&1
      return 1
    fi
    sleep 2; waited=$((waited + 2))
  done
  say "oticas-site-app-$idle saudável em ${waited}s (porta $(port_of "$idle"))"

  # 4. Virada do tráfego.
  local legacy=""
  write_upstream "$idle"
  if running oticas-site-proxy; then
    if ! reload_proxy; then
      say "ERRO: nginx recusou a configuração; tráfego segue na cor anterior"
      [ -n "$active" ] && write_upstream "$active"
      compose --profile "$idle" stop "app-$idle" >> "$log" 2>&1
      return 1
    fi
  else
    # Primeira migração: o container antigo "oticas-site-app" ocupa a porta do site; a troca leva ~1 s.
    if running oticas-site-app; then legacy="oticas-site-app"; docker stop -t 20 oticas-site-app >> "$log" 2>&1; fi
    if ! compose up -d --no-deps proxy >> "$log" 2>&1; then
      say "ERRO: proxy não subiu; religando o container antigo"
      [ -n "$legacy" ] && docker start "$legacy" >> "$log" 2>&1
      compose --profile "$idle" stop "app-$idle" >> "$log" 2>&1
      return 1
    fi
  fi

  waited=0
  until healthy "$site_port" "$sha"; do
    if [ "$waited" -ge "$switch_timeout" ]; then
      say "ERRO: porta $site_port não confirmou $sha em ${switch_timeout}s; ROLLBACK automático"
      if [ -n "$active" ] && running "oticas-site-app-$active"; then
        write_upstream "$active"; reload_proxy
        say "rollback: tráfego de volta para oticas-site-app-$active"
      elif [ -n "$legacy" ]; then
        compose stop proxy >> "$log" 2>&1; docker start "$legacy" >> "$log" 2>&1
        say "rollback: container antigo oticas-site-app religado na porta $site_port"
      fi
      compose --profile "$idle" stop "app-$idle" >> "$log" 2>&1
      return 1
    fi
    sleep 1; waited=$((waited + 1))
  done
  echo "$idle" > "$runtime/active-color"
  say "tráfego na cor $idle (confirmado na porta $site_port em ${waited}s)"

  # 5. A cor antiga termina o que estava fazendo e é desligada.
  sleep "$drain_seconds"
  if [ -n "$active" ] && running "oticas-site-app-$active"; then compose --profile "$active" stop -t 30 "app-$active" >> "$log" 2>&1; fi
  [ -n "$legacy" ] && docker rm "$legacy" >> "$log" 2>&1 && say "container antigo oticas-site-app removido (migração para blue/green concluída)"

  # Retenção: só as 3 últimas releases (as cores em uso nunca são apagadas).
  local releases="$runtime/releases"
  { grep -vxF "$sha" "$releases" 2>/dev/null; echo "$sha"; } > "$releases.tmp" && mv -f "$releases.tmp" "$releases"
  local old
  for old in $(head -n -"$keep_releases" "$releases"); do
    docker rmi "oticas-site-app:$old" >/dev/null 2>&1 || true
  done
  tail -n "$keep_releases" "$releases" > "$releases.tmp" && mv -f "$releases.tmp" "$releases"
  docker image prune -f >/dev/null 2>&1 || true

  say "OK: $version ($sha) no ar na cor $idle em $((SECONDS - started))s, sem queda"
  return 0
}

main "$@"
exit $?
