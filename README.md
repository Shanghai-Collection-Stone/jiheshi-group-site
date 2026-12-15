# 集合石集团官网

纯静态站点：`index.html` + `img/` + `media/`，无构建步骤，任意静态托管（Nginx、GitHub Pages、对象存储）直接部署即可。

## 上线前待办

- 页脚已挂 `沪ICP备2025118772号-1`（站点在 superboxlink.com 下，用上海超盒的网站备案号），链接到 https://beian.miit.gov.cn/ 。以后换到集合石自己的域名时，改成新域名的备案号
- www.superboxlink.com 配好 HTTPS 后，把文旅站页脚里指向集团官网的链接从 http 改成 https

## 微信分享卡片

- 在微信聊天里直接发网址：对方看到的只是一条文字链接，微信不读 og 标签。`<head>` 里的 description / og 标签和 `img/share.jpg` 是给 QQ、微博、飞书等平台预览用的。
- 在微信里点「…」分享：用 JS-SDK 定制，需要服务器上的签名服务 `server/wx-share-sign.mjs`。它不随站点同步，要单独部署一次，见 [server/README.md](server/README.md)。文旅站（jiheshi-wenlv-site）、AI 指挥官站（index-ai-manger）、派对站（index-web）、设备站（company-index）也共用这个服务。
- 能出卡片的前提：网页要从公众号菜单或文章、扫二维码、别人转发来的卡片打开，再点「…」转发。从聊天里点文字链接打开的网页，转发出去会被微信降级成一条链接，接口都返回 ok 也一样；电脑版微信不支持定制分享。所以要推广的链接放进服务号菜单，或印成二维码。
- 改分享文案：改 `index.html` 末尾脚本里的 `SHARE`，`<head>` 里的 og 标签最好同步改。

## 自动部署

参照 company-index：推送到 `main` 后，上海 self-hosted runner 拉取代码，用 `.github/scripts/deploy-static.sh` 把静态文件 rsync 到宝塔站点目录（工作流：`.github/workflows/deploy-shanghai.yml`，也可在 Actions 页面手动触发）。

首次使用前需要：

1. 在宝塔面板创建站点，根目录填 `/www/wwwroot/jiheshi-group-site`（或在仓库 Variables 里设 `SITE_DIR` 指向实际目录）。目录不存在时部署会直接失败，不会自动创建。
2. 确认上海 runner 对本仓库可用（组织级 runner 需把本仓库加入可用范围）。
3. 可选：在仓库 Variables 里设 `SITE_HOST` 为站点域名，部署后会在服务器本机按域名请求首页做自检。
