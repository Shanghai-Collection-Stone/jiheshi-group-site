# 集合石集团官网

纯静态站点：`index.html` + `img/` + `media/`，无构建步骤，任意静态托管（Nginx、GitHub Pages、对象存储）直接部署即可。

## 上线前待办

- 页脚 ICP 备案号暂时留空，拿到后补上
- www.superboxlink.com 配好 HTTPS 后，把文旅站页脚里指向集团官网的链接从 http 改成 https

## 微信分享卡片

- 粘贴链接到聊天：读 `index.html` `<head>` 里的 description / og 标签，分享图是 `img/share.jpg`。
- 在微信里点「…」分享：用 JS-SDK 定制，需要服务器上的签名服务 `server/wx-share-sign.mjs`。它不随站点同步，要单独部署一次，见 [server/README.md](server/README.md)。文旅站（jiheshi-wenlv-site）和 AI 指挥官站（index-ai-manger）也共用这个服务。
- 改分享文案：改 `index.html` 末尾脚本里的 `SHARE`，`<head>` 里的 og 标签最好同步改。

## 自动部署

参照 company-index：推送到 `main` 后，上海 self-hosted runner 拉取代码，用 `.github/scripts/deploy-static.sh` 把静态文件 rsync 到宝塔站点目录（工作流：`.github/workflows/deploy-shanghai.yml`，也可在 Actions 页面手动触发）。

首次使用前需要：

1. 在宝塔面板创建站点，根目录填 `/www/wwwroot/jiheshi-group-site`（或在仓库 Variables 里设 `SITE_DIR` 指向实际目录）。目录不存在时部署会直接失败，不会自动创建。
2. 确认上海 runner 对本仓库可用（组织级 runner 需把本仓库加入可用范围）。
3. 可选：在仓库 Variables 里设 `SITE_HOST` 为站点域名，部署后会在服务器本机按域名请求首页做自检。
