// cloudfunctions/generate_qrcode/index.js
// 为公开活动生成小程序码，支持 HTTP GET/OPTIONS。
// 说明：微信「云调用」只在小程序端触发时才会授权，因此 HTTP 触发时
// 改用 AppID + AppSecret 直接调用微信接口获取 access_token。

const cloud = require('wx-server-sdk');
const https = require('https');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const APPID = process.env.WX_APPID || 'wx672a5ede37873573';
const APP_SECRET = process.env.WX_APP_SECRET || '';

const ALLOWED_ORIGINS = [
  'https://linte1.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
];

let tokenCache = { token: '', expiresAt: 0 };

function isHttp(event) {
  return Boolean(event && event.httpMethod);
}

function respond(event, result) {
  if (!isHttp(event)) return result;

  const headers = event.headers || {};
  const origin = headers.origin || headers.Origin;
  const responseHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
  if (ALLOWED_ORIGINS.includes(origin)) {
    responseHeaders['Access-Control-Allow-Origin'] = origin;
  }

  return {
    statusCode: result.code,
    headers: responseHeaders,
    body: JSON.stringify(result)
  };
}

/** 发起 HTTPS 请求，返回 { statusCode, buffer } */
function httpsBuffer(url, method = 'GET', body = null, redirects = 0) {
  return new Promise((resolve, reject) => {
    const headers = { Connection: 'close', 'Content-Type': 'application/json' };
    if (body) headers['Content-Length'] = Buffer.byteLength(body);
    const req = https.request(url, {
      method,
      timeout: 10000,
      agent: false,
      headers
    }, (res) => {
      const statusCode = res.statusCode || 0;
      const location = res.headers.location;
      if ([301, 302, 303, 307, 308].includes(statusCode) && location && redirects < 3) {
        res.resume();
        const nextUrl = location.startsWith('http') ? location : new URL(location, url).toString();
        resolve(httpsBuffer(nextUrl, method === 'POST' ? 'GET' : method, null, redirects + 1));
        return;
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ statusCode, buffer: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('微信接口请求超时')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function parseWechatError(buffer) {
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch (e) {
    return { errmsg: buffer.toString('utf8').slice(0, 200) };
  }
}

async function getAccessToken() {
  if (tokenCache.token && tokenCache.expiresAt > Date.now()) {
    return tokenCache.token;
  }
  if (!APP_SECRET) {
    const err = new Error('未配置 WX_APP_SECRET 环境变量');
    err.statusCode = 503;
    throw err;
  }

  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${APPID}&secret=${APP_SECRET}`;
  let resp;
  try {
    resp = await httpsBuffer(url);
  } catch (e) {
    throw new Error(`请求微信 access_token 接口失败：${e.message}`);
  }
  const json = parseWechatError(resp.buffer);
  if (!json.access_token) {
    throw new Error(`获取 access_token 失败：${json.errcode || ''} ${json.errmsg || ''}`);
  }

  tokenCache = {
    token: json.access_token,
    expiresAt: Date.now() + Math.max(0, (json.expires_in || 7200) - 300) * 1000
  };
  return tokenCache.token;
}

async function fetchQrByApi(apiUrl, activityId, withEnvVersion = true) {
  const versions = withEnvVersion ? ['release', 'trial', 'develop'] : [''];
  let lastError = null;

  for (const envVersion of versions) {
    const payload = {
      path: `pages/detail/detail?id=${activityId}`,
      width: 430
    };
    if (withEnvVersion) {
      payload.check_path = false;
      payload.env_version = envVersion;
    }
    const body = JSON.stringify(payload);
    let resp;
    try {
      resp = await httpsBuffer(apiUrl, 'POST', body);
    } catch (e) {
      throw new Error(`请求微信小程序码接口失败：${e.message}`);
    }
    const buffer = resp.buffer;
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return buffer;
    }
    const err = parseWechatError(buffer);
    const head = buffer.slice(0, 120).toString('utf8').replace(/\s+/g, ' ');
    lastError = new Error(`生成失败(${envVersion || 'default'}) status=${resp.statusCode} len=${buffer.length} body=${head} errcode=${err.errcode || ''} errmsg=${err.errmsg || ''}`);
    // access_token 失效时清空缓存，交由下次调用重试
    if (err.errcode === 40001 || err.errcode === 42001) {
      tokenCache = { token: '', expiresAt: 0 };
    }
  }
  throw lastError || new Error('微信接口未返回小程序码图片');
}

async function fetchWxaCode(activityId) {
  const token = await getAccessToken();
  try {
    return await fetchQrByApi(`https://api.weixin.qq.com/wxa/getwxacode?access_token=${token}`, activityId);
  } catch (codeError) {
    // 小程序码接口受限时，退回「小程序二维码」接口
    try {
      return await fetchQrByApi(`https://api.weixin.qq.com/cgi-bin/wxaapp/createwxaqrcode?access_token=${token}`, activityId, false);
    } catch (qrError) {
      throw new Error(`小程序码：${codeError.message}；二维码：${qrError.message}`);
    }
  }
}

exports.main = async (event = {}) => {
  const http = isHttp(event);
  const method = String(event.httpMethod || '').toUpperCase();

  if (http && method === 'OPTIONS') {
    return respond(event, { code: 200, msg: 'OK', data: null });
  }
  if (http && method !== 'GET') {
    return respond(event, { code: 405, msg: '请求方法不支持', data: null });
  }

  const params = http ? (event.queryStringParameters || {}) : event;
  const { activityId } = params;
  if (!activityId) {
    return respond(event, { code: 400, msg: '缺少活动ID', data: null });
  }

  try {
    const activityRes = await db.collection('activities')
      .where({ _id: activityId, status: 'online' })
      .limit(1)
      .get();
    if (!activityRes.data[0]) {
      return respond(event, { code: 404, msg: '活动不存在或已下线', data: null });
    }

    const buffer = await fetchWxaCode(activityId);

    return respond(event, {
      code: 200,
      data: {
        base64: `data:image/png;base64,${buffer.toString('base64')}`,
        activityId
      }
    });
  } catch (err) {
    console.error('[generate_qrcode] Error:', err);
    const code = err.statusCode === 503 ? 503 : 500;
    const msg = err.statusCode === 503 ? '小程序码服务未配置' : '生成小程序码失败';
    const detail = String((err && err.message) || err || '').slice(0, 300);
    return respond(event, { code, msg, detail, data: null });
  }
};
