// cloudfunctions/generate_qrcode/index.js
// 为公开活动生成小程序码，支持小程序云调用和 HTTP GET/OPTIONS。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const ALLOWED_ORIGINS = [
  'https://linte1.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
];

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

    const result = await cloud.openapi.wxacode.get({
      path: `pages/detail/detail?id=${activityId}`,
      width: 430
    });
    if (!result || !result.buffer) throw new Error('微信接口未返回小程序码图片');

    return respond(event, {
      code: 200,
      data: {
        base64: `data:image/png;base64,${Buffer.from(result.buffer).toString('base64')}`,
        activityId
      }
    });
  } catch (err) {
    console.error('[generate_qrcode] Error:', err);
    return respond(event, { code: 500, msg: '生成二维码失败', data: null });
  }
};
