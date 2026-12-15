# 微信分享签名服务（wx-share-sign）

让我们的网站在微信里点右上角「…」分享时，卡片的标题、描述、图片、链接都按我们写的来。各站共用这一个服务：

| 站点 | 仓库 | 页面端在哪 | `/api/wx/` 怎么到服务 |
| --- | --- | --- | --- |
| www.superboxlink.com（集团） | jiheshi-group-site | `index.html` 末尾脚本的 `SHARE` | 本站 nginx 反代 |
| wenlv.superboxlink.com（文旅） | jiheshi-wenlv-site | `index.html` 末尾脚本的 `SHARE` | 本站 nginx 反代 |
| index.superboxlink.com（AI 指挥官） | index-ai-manger | `app/wechat-share/WechatShare.tsx`，文案读各页 metadata | Next 转发到 www 站 |
| daily.superboxlink.com（超级派对） | index-web | `assets/wx-share.js`，文案读各页 title / description | 本站 nginx 反代到 www 站 |
| device.superboxlink.com（设备 · 月亮马戏团） | company-index | `index.html` 末尾脚本的 `SHARE` | 本站 nginx 反代 |

- 页面端：只在微信里加载 JS-SDK，向本站的 `/api/wx/sign` 要签名。
- 服务器分两台：www、wenlv、device 在同一台，签名服务就部署在这台；daily、index 在另一台，它们的 `/api/wx/` 要转发到 `https://www.superboxlink.com/api/wx/`，不能反代到本机端口。
- 服务端：本目录的 `wx-share-sign.mjs`，用 AppSecret 换 jsapi_ticket 并签名。AppSecret 不能出现在网页里，所以必须有这个服务。jsapi_ticket 是按公众号发的、不分域名，所以多个站共用一个服务即可，IP 白名单也只用配这一台。

本目录在 `.deployignore` 里，不会被同步到网站根目录。服务要单独部署一次，之后基本不用动。

## 一次性准备（公众号后台）

1. **JS 接口安全域名**：`www.superboxlink.com`（已完成）、`wenlv.superboxlink.com`、`index.superboxlink.com`、`daily.superboxlink.com`、`device.superboxlink.com`。最多 5 个，现在正好用满；每月修改次数也有限。每个域名的根目录都要能访问到后台给的校验文件 `MP_verify_*.txt`：
   - 校验文件一个公众号只有一个，所有域名用同一个：`MP_verify_yWhUQwSn5y9IwEDY.txt`（已在集团站根目录）。
   - 集团站、文旅站、设备站：手动传到站点根目录，三个仓库的部署脚本都已设置不会删除它。
   - 派对站：放在服务器 `/www/ace.c/index-web/` 根目录（git 未跟踪文件，`git pull` 不受影响）。
   - AI 指挥官站：放进 index-ai-manger 仓库的 `public/`，重新构建镜像后生效。
2. **IP 白名单**：「设置与开发 → 基本配置 → IP 白名单」加上这台服务器的出口 IP `101.133.129.237`（已生效）。不加的话取 token 会报 `40164`。
3. **分享接口权限**：公众号需要完成微信认证，「接口权限」里「分享接口」应为“已获得”。

## 部署服务（上海服务器 101.133.129.237，已部署）

这台没有装 Node，服务跑在 Docker 容器 `jiheshi-wx` 里，用服务器上已有的 `node:20-alpine` 镜像。目录 `/www/server/jiheshi-wx/` 放 `wx-share-sign.mjs` 和 `wx.env`（root 600），只读挂进容器；端口只映射到本机 `127.0.0.1:3901`。

```bash
mkdir -p /www/server/jiheshi-wx && chmod 700 /www/server/jiheshi-wx && cd /www/server/jiheshi-wx
# 放入仓库里的 server/wx-share-sign.mjs；wx.env 按 server/wx.env.example 填好，chmod 600

docker run -d --name jiheshi-wx --restart unless-stopped \
  -p 127.0.0.1:3901:3901 -e HOST=0.0.0.0 -e TZ=Asia/Shanghai \
  -v /www/server/jiheshi-wx:/app:ro -w /app \
  --log-opt max-size=10m --log-opt max-file=3 \
  node:20-alpine node wx-share-sign.mjs

curl -s http://127.0.0.1:3901/api/wx/health   # {"ok":true,...}
docker logs jiheshi-wx                         # 启动时打印“允许域名”
```

**更新服务**：把新版 `wx-share-sign.mjs` 覆盖到 `/www/server/jiheshi-wx/`，然后 `docker restart jiheshi-wx`。改了 `wx.env` 也是重启容器。如果 `wx.env` 里自己写了 `ALLOWED_HOSTS`，它会覆盖默认值，要把所有域名都写全。

## nginx 反向代理

www、wenlv、device（同一台服务器）已配置：放在宝塔站点的扩展目录里，不改主配置，宝塔改站点设置时也不会被覆盖：
`/www/server/panel/vhost/nginx/extension/www.superboxlink.com/wx-share.conf`、`…/extension/wenlv.superboxlink.com/wx-share.conf`、`…/extension/device.superboxlink.com/wx-share.conf`，内容：

```nginx
location ^~ /api/wx/ {
    proxy_pass http://127.0.0.1:3901;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

保存后自检：

```bash
curl -s 'https://www.superboxlink.com/api/wx/sign?url=https%3A%2F%2Fwww.superboxlink.com%2F'
curl -s 'https://wenlv.superboxlink.com/api/wx/sign?url=https%3A%2F%2Fwenlv.superboxlink.com%2F'
curl -s 'https://index.superboxlink.com/api/wx/sign?url=https%3A%2F%2Findex.superboxlink.com%2F'
curl -s 'https://daily.superboxlink.com/api/wx/sign?url=https%3A%2F%2Fdaily.superboxlink.com%2F'
curl -s 'https://device.superboxlink.com/api/wx/sign?url=https%3A%2F%2Fdevice.superboxlink.com%2F'
# 返回 {"appId":"wx…","timestamp":…,"nonceStr":"…","signature":"…"} 即正常
```

另一台服务器上的两个站：

- AI 指挥官站（Next.js）：`next.config.js` 已把 `/api/wx/*` 转发到 `https://www.superboxlink.com/api/wx/*`，不用改 nginx。
- 派对站（daily，已配置）：它的站点配置没有引用扩展目录，所以直接写在 `/www/server/panel/vhost/nginx/html_daily.superboxlink.com.conf` 的 `#REWRITE-END` 后面（改前备份在 `/root/nginx-backup/`）：

  ```nginx
  location ^~ /api/wx/ {
      proxy_pass https://www.superboxlink.com;
      proxy_set_header Host www.superboxlink.com;
      proxy_ssl_server_name on;
  }
  ```

## 在微信里验证

在微信里打开 `https://www.superboxlink.com/?wxdebug=1`（其他站同理），会弹出 `config:ok` 和两个分享接口的 `ok`。

再看卡片：去掉 `wxdebug`，在电脑 Chrome 里右键「为此页面创建二维码」，用手机微信扫码打开，点右上角「…」→「转发给朋友」→ 文件传输助手，应是带缩略图的卡片。**别从聊天里的文字链接点开测**：那样打开的网页，微信一定把转发降级成链接，接口返回 ok 也没用。电脑版微信不支持定制分享（`function not implement`）。

AI 指挥官站要在 iPhone 和安卓上各测一次：先从首页点进一篇博客，再分享，确认没有 `invalid signature`，卡片也是那篇文章的标题。

## 常见错误

| 现象 / 错误码 | 原因 |
| --- | --- |
| 签名接口 400 | 页面域名不在服务的 `ALLOWED_HOSTS` 里（新站点接入时最常见） |
| 签名接口 404 | 该站点的 nginx 没把 `/api/wx/` 反代过来，请求落到了静态文件 |
| 签名接口 502，日志里 `40164` | 服务器 IP 不在公众号 IP 白名单 |
| 签名接口 502，日志里 `40125` / `40013` | AppSecret 或 AppID 填错 |
| `config:invalid signature` | 页面地址和签名用的地址不一致；或 nginx / CDN 改写了地址 |
| `config:invalid url domain` | 当前访问的域名不在 JS 接口安全域名里（例如不带 www 访问）；或 `wx.env` 里的 AppID 不是配了安全域名的那个公众号 |
| `the permission value is offline verifying` | 公众号没有分享接口权限（未认证），或不是在微信里打开 |
| 接口都 ok，转发出去仍是一条链接 | 网页是从聊天里的文字链接打开的，微信对这种入口一律降级。改用扫码、服务号菜单或卡片打开 |
| `updateTimelineShareData:function not implement` | 电脑版微信，不支持定制分享 |
