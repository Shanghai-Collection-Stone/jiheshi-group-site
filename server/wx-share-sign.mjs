#!/usr/bin/env node
// 微信 JS-SDK 签名服务：集团站、文旅站、AI 指挥官站、派对站在微信里“分享给朋友 / 分享到朋友圈”定制卡片共用这一个服务。
// 零依赖，Node 18+。只监听本机端口，由 nginx 把 /api/wx/ 反向代理过来。部署步骤见同目录 README.md。
//
// 配置：环境变量，或同目录 wx.env 文件里的 KEY=VALUE（环境变量优先）
//   WX_APP_ID / WX_APP_SECRET  公众号 AppID / AppSecret（必填；只放服务器，不进仓库）
//   PORT                       监听端口，默认 3901
//   ALLOWED_HOSTS              允许签名的页面域名，逗号分隔，默认 www.superboxlink.com,superboxlink.com,
//                              wenlv.superboxlink.com,index.superboxlink.com,daily.superboxlink.com,
//                              device.superboxlink.com
//                              （新站点接入要加在这里，并加进公众号 JS 接口安全域名）
//
// 接口：
//   GET /api/wx/sign?url=<当前页面地址，去掉 # 之后的部分>  ->  { appId, timestamp, nonceStr, signature }
//   GET /api/wx/health                                       ->  { ok, ticketCached }
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(process.env.WX_ENV_FILE || path.join(here, 'wx.env'));

const APP_ID = process.env.WX_APP_ID;
const APP_SECRET = process.env.WX_APP_SECRET;
if (!APP_ID || !APP_SECRET) {
  console.error('缺少 WX_APP_ID / WX_APP_SECRET：写进环境变量，或同目录的 wx.env');
  process.exit(1);
}
const PORT = Number(process.env.PORT || 3901);
const HOST = process.env.HOST || '127.0.0.1';
const ALLOWED = new Set((process.env.ALLOWED_HOSTS || 'www.superboxlink.com,superboxlink.com,wenlv.superboxlink.com,index.superboxlink.com,daily.superboxlink.com,device.superboxlink.com')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
const API = process.env.WX_API_BASE || 'https://api.weixin.qq.com'; // 只在本地测试时改

function loadEnvFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

async function wxApi(pathname, init) {
  const res = await fetch(API + pathname, { ...init, signal: AbortSignal.timeout(8000) });
  const data = await res.json();
  if (data.errcode) {
    // 日志里只写接口路径，不带 access_token
    const err = new Error(`微信接口 ${pathname.split('?')[0]} 返回 ${data.errcode} ${data.errmsg || ''}`.trim());
    err.wx = data.errcode;
    throw err;
  }
  return data;
}

// 有效期留 5 分钟余量；剩余时间本来就很短时按一半算，避免每次请求都去微信取
const expiry = sec => Date.now() + (sec > 600 ? sec - 300 : sec / 2) * 1000;
const cache = { token: null, ticket: null, failUntil: 0, lastError: null };
let inflight = null;

// 用 stable_token：普通模式下，同一个公众号的其他系统也在取 access_token 时不会互相刷掉
async function getToken() {
  if (cache.token && cache.token.exp > Date.now()) return cache.token.value;
  const d = await wxApi('/cgi-bin/stable_token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credential', appid: APP_ID, secret: APP_SECRET, force_refresh: false }),
  });
  cache.token = { value: d.access_token, exp: expiry(d.expires_in) };
  return d.access_token;
}

async function fetchTicket(retry = true) {
  const token = await getToken();
  try {
    return await wxApi(`/cgi-bin/ticket/getticket?access_token=${encodeURIComponent(token)}&type=jsapi`);
  } catch (e) {
    // token 失效（被别处强制刷新等）：丢掉缓存重取一次
    if (retry && [40001, 40014, 42001].includes(e.wx)) { cache.token = null; return fetchTicket(false); }
    throw e;
  }
}

async function getTicket() {
  if (cache.ticket && cache.ticket.exp > Date.now()) return cache.ticket.value;
  // 刚失败过就先别打微信接口（IP 白名单没配之类的错误，每次访问都去请求只会更糟）
  if (Date.now() < cache.failUntil) throw cache.lastError;
  inflight ||= fetchTicket()
    .then(d => { cache.ticket = { value: d.ticket, exp: expiry(d.expires_in) }; return d.ticket; })
    .catch(e => { cache.lastError = e; cache.failUntil = Date.now() + 30_000; throw e; })
    .finally(() => { inflight = null; });
  return inflight;
}

export function sign(ticket, url, nonceStr, timestamp) {
  // 微信规定的拼接顺序（参数名按 ASCII 排序），url 不含 # 及之后部分，不做任何转义
  return crypto.createHash('sha1')
    .update(`jsapi_ticket=${ticket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${url}`)
    .digest('hex');
}

function pageUrl(raw) {
  const url = raw.split('#')[0];
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !ALLOWED.has(u.hostname.toLowerCase())) return null;
  return url; // 原样签名：必须和页面里 location.href.split('#')[0] 一字不差
}

const server = http.createServer(async (req, res) => {
  const reply = (code, body) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const u = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return reply(405, { error: '只支持 GET' });
  if (u.pathname === '/api/wx/health') {
    return reply(200, { ok: true, ticketCached: Boolean(cache.ticket && cache.ticket.exp > Date.now()) });
  }
  if (u.pathname !== '/api/wx/sign') return reply(404, { error: 'not found' });

  const url = pageUrl(u.searchParams.get('url') || '');
  if (!url) return reply(400, { error: '缺少 url 参数，或域名不在 ALLOWED_HOSTS 里' });
  try {
    const ticket = await getTicket();
    const nonceStr = crypto.randomBytes(12).toString('hex');
    const timestamp = Math.floor(Date.now() / 1000);
    reply(200, { appId: APP_ID, timestamp, nonceStr, signature: sign(ticket, url, nonceStr, timestamp) });
  } catch (e) {
    console.error(new Date().toISOString(), e.message);
    reply(502, { error: '获取 jsapi_ticket 失败', errcode: e.wx });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`wx-share-sign 已启动 http://${HOST}:${PORT}  允许域名：${[...ALLOWED].join(', ')}`);
});
