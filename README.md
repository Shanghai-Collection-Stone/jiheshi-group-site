# 集合石集团官网

纯静态站点：`index.html` + `img/` + `media/`，无构建步骤，任意静态托管（Nginx、GitHub Pages、对象存储）直接部署即可。

## 上线前待办

- 两个站点之间的互链目前指向 claude.ai 预览地址，上线前替换为正式域名
- 页脚 ICP 备案号、公司地址为占位，需补全

## 自动部署

参照 company-index：推送到 `main` 后，上海 self-hosted runner 拉取代码，用 `.github/scripts/deploy-static.sh` 把静态文件 rsync 到宝塔站点目录（工作流：`.github/workflows/deploy-shanghai.yml`，也可在 Actions 页面手动触发）。

首次使用前需要：

1. 在宝塔面板创建站点，根目录填 `/www/wwwroot/jiheshi-group-site`（或在仓库 Variables 里设 `SITE_DIR` 指向实际目录）。目录不存在时部署会直接失败，不会自动创建。
2. 确认上海 runner 对本仓库可用（组织级 runner 需把本仓库加入可用范围）。
3. 可选：在仓库 Variables 里设 `SITE_HOST` 为站点域名，部署后会在服务器本机按域名请求首页做自检。
