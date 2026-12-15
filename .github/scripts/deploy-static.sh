#!/usr/bin/env bash
# 把仓库里的静态文件同步到宝塔站点目录。
# 由 .github/workflows/deploy-shanghai.yml 在上海 runner 上调用；也可以在服务器仓库目录里手动执行：
#   SITE_DIR=/www/wwwroot/jiheshi-group-site bash .github/scripts/deploy-static.sh
set -euo pipefail

SRC_DIR="${SRC_DIR:-$(pwd)}"
SITE_DIR="${SITE_DIR:?SITE_DIR 未设置}"
SITE_HOST="${SITE_HOST:-}"
SITE_OWNER="${SITE_OWNER:-www:www}"

cd "$SRC_DIR"
test -f index.html || { echo "✗ $SRC_DIR 下没有 index.html"; exit 1; }
test -f .deployignore || { echo "✗ 缺少 .deployignore，不知道哪些文件不该发布"; exit 1; }

# 不自动建目录：目录不存在通常是宝塔还没建站，文件同步过去也没有 nginx 在读，宁可在这里失败。
if [ ! -d "$SITE_DIR" ]; then
  echo "✗ 站点目录 $SITE_DIR 不存在：先在宝塔面板创建站点（根目录填 $SITE_DIR），再重新运行"
  exit 1
fi

# 占位符只告警不拦截，未填的联系方式页面本身会隐藏
placeholder_files="$(grep -l '【' index.html robots.txt sitemap.xml llms.txt 2>/dev/null || true)"
if [ -n "$placeholder_files" ]; then
  echo "::warning::这些文件仍有【…】占位符（域名/电话/备案号等）：$(echo $placeholder_files)"
fi

# --checksum 且不带 -t：内容没变的文件连 mtime 都不动，浏览器缓存 / ETag 不会因为每次部署失效。
# P 规则保护宝塔放在站点根目录的文件：.user.ini 带 chattr +i 删不掉、.well-known 是 SSL 续期用的。
# MP_verify_*.txt 是微信公众号「JS 接口安全域名」的校验文件，手动传到站点根目录，不能被 --delete 删掉。
# --delay-updates 让改动的文件在最后一起换上，减少访客看到新旧混合页面的窗口。
rsync -rlpog --checksum --delete --delay-updates \
  --chown="$SITE_OWNER" --chmod=D755,F644 \
  --filter='P /.user.ini' \
  --filter='P /.htaccess' \
  --filter='P /.well-known/' \
  --filter='P /404.html' \
  --filter='P /MP_verify_*.txt' \
  --exclude-from=.deployignore \
  --itemize-changes \
  ./ "$SITE_DIR/"

echo "✓ 已同步到 $SITE_DIR ($(git rev-parse --short HEAD 2>/dev/null || echo unknown))"

# 上线自检：本机按域名请求首页（跟随 http→https 跳转），内容要和刚同步的 index.html 一致。
# 不一致最常见的原因是宝塔站点根目录没指到 $SITE_DIR。
if [ -z "$SITE_HOST" ]; then
  echo "::notice::未设置仓库变量 SITE_HOST，跳过上线自检"
  exit 0
fi

expected="$(sha256sum index.html | cut -d' ' -f1)"
served="$(curl -fsSL -k --max-time 15 \
  --resolve "$SITE_HOST:80:127.0.0.1" \
  --resolve "$SITE_HOST:443:127.0.0.1" \
  "http://$SITE_HOST/" | sha256sum | cut -d' ' -f1)" || {
  echo "✗ 本机请求 http://$SITE_HOST/ 失败：检查宝塔里该域名的站点是否存在"
  exit 1
}

if [ "$served" != "$expected" ]; then
  echo "✗ nginx 返回的首页和刚同步的 index.html 不一致：检查宝塔站点 $SITE_HOST 的根目录是否为 $SITE_DIR"
  exit 1
fi
echo "✓ $SITE_HOST 首页已是最新版本"
