#!/usr/bin/env bash
set -eo pipefail

usage() {
  cat <<'EOF'
用法：./start-web.sh [native|thingsboard] [--port 端口]

默认使用原生登录和空闲端口。打开终端打印的完整网址，按 Ctrl+C 停止。
ThingsBoard 模式使用预设服务地址和用户 ID 启动 EIoT 工作台，
个人数据默认保存在 ~/.dsh-hosts/<用户ID>。可通过 THINGSBOARD_URL 和 DSH_INSTANCE_ID 覆盖预设值。

示例：
  ./start-web.sh
  ./start-web.sh native --port 3082
  ./start-web.sh thingsboard
  DSH_INSTANCE_ID=用户ID ./start-web.sh thingsboard
EOF
}

mode=${DSH_WEB_AUTH:-native}
case ${1:-} in
  native|thingsboard) mode=$1; shift ;;
esac
case ${1:-} in
  -h|--help) usage; exit 0 ;;
esac

port=0
if (( $# )); then
  if [[ $# != 2 || $1 != --port || ! $2 =~ ^[0-9]{1,5}$ ]] || (( 10#$2 > 65535 )); then
    usage >&2
    exit 2
  fi
  port=$2
fi

case $mode in
  thingsboard)
    export THINGSBOARD_URL="${THINGSBOARD_URL:-http://10.88.0.2:18080/}"
    export DSH_INSTANCE_ID="${DSH_INSTANCE_ID:-ec2882c0-6964-11f1-9146-c78c3e9c6c4b}"
    if [[ $DSH_INSTANCE_ID == */* || $DSH_INSTANCE_ID == . || $DSH_INSTANCE_ID == .. ]]; then
      echo '请将 DSH_INSTANCE_ID 设为 ThingsBoard 用户 ID。' >&2
      exit 2
    fi
    export DSH_HOME="${DSH_HOME:-$HOME/.dsh-hosts/$DSH_INSTANCE_ID}"
    export EIOT_WEB_SHELL="${EIOT_WEB_SHELL:-1}"
    export EIOT_DATABASE_URL="${EIOT_DATABASE_URL:-postgres://postgres:chem_secret@10.88.0.2:5432/eiot}"
    export EIOT_R01_DEVICE_ID="${EIOT_R01_DEVICE_ID:-952c6340-7771-11f1-aed8-2b3e7af0720a}"
    export EIOT_R01_TEMPERATURE_KEY="${EIOT_R01_TEMPERATURE_KEY:-PV.CV}"
    ;;
  native) ;;
  *) echo 'DSH_WEB_AUTH 支持 native 和 thingsboard。' >&2; exit 2 ;;
esac
export DSH_WEB_AUTH="$mode"

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if ! command -v node >/dev/null || ! command -v pnpm >/dev/null; then
  nvm_script="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  if [[ -s $nvm_script ]]; then
    . "$nvm_script" --no-use
    nvm use --silent default
  fi
fi
if ! command -v node >/dev/null || ! command -v pnpm >/dev/null; then
  echo '请先安装 package.json 指定版本的 Node.js 和 pnpm。' >&2
  exit 1
fi

if [[ ! -x node_modules/.bin/tsx ]]; then
  pnpm install --frozen-lockfile
fi
if [[ ! -f apps/web/dist/index.html || ! -f packages/bundle/web-app/lib/index.js ]]; then
  pnpm run build:artifacts
fi
exec pnpm run start:web --port "$port" --no-open
