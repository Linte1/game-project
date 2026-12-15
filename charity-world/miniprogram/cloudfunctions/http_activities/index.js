// cloudfunctions/http_activities/index.js
// 公益活动公开列表与详情，支持小程序云调用和 HTTP GET/OPTIONS。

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

function toCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function toCoordinate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toActivityDTO(activity) {
  const location = activity.location && typeof activity.location === 'object'
    ? activity.location
    : {};
  const locationText = typeof activity.location === 'string'
    ? activity.location
    : (typeof location.address === 'string' ? location.address : '');
  const enrolled = toCount(activity.enrolledCount);
  const maxQuota = toCount(activity.maxQuota);

  return {
    id: activity._id,
    title: activity.title || '',
    category: activity.category || '',
    desc: activity.desc || '',
    organizer: activity.organizer || '',
    location: locationText,
    lat: toCoordinate(location.lat !== undefined && location.lat !== null ? location.lat : activity.lat),
    lng: toCoordinate(location.lng !== undefined && location.lng !== null ? location.lng : activity.lng),
    province: activity.province || '',
    city: activity.city || '',
    phone: activity.phone || '',
    date: activity.date || '',
    time: activity.time || '',
    enrolled,
    maxQuota,
    left: Math.max(0, maxQuota - enrolled),
    status: activity.status || '',
    urgent: Boolean(activity.urgent)
  };
}

function toTimestamp(value) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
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

  try {
    if (params.id) {
      const activityRes = await db.collection('activities')
        .where({ _id: params.id, status: 'online' })
        .limit(1)
        .get();
      const activity = activityRes.data[0];
      if (!activity) {
        return respond(event, { code: 404, msg: '活动不存在或已下线', data: null });
      }

      let myRegistration = null;
      let userInfo = null;
      const wxContext = cloud.getWXContext() || {};
      const openid = wxContext.OPENID;
      if (openid) {
        const registrationRes = await db.collection('registrations')
          .where({ _id: `${params.id}_${openid}`, openid })
          .limit(1)
          .get();
        const registration = registrationRes.data[0];
        if (registration) {
          myRegistration = { id: registration._id, status: registration.status };
        }

        // 返回当前登录态，供详情页判断是否已设置资料
        try {
          const userRes = await db.collection('users').doc(openid).get();
          const profile = userRes.data || {};
          if (profile.nickName || profile.avatarUrl) {
            userInfo = {
              nickName: profile.nickName || '',
              avatarUrl: profile.avatarUrl || ''
            };
          }
        } catch (e) {
          userInfo = null;
        }
      }

      return respond(event, {
        code: 200,
        data: { activity: toActivityDTO(activity), myRegistration, userInfo }
      });
    }

    const parsedLimit = Number(params.limit);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(Math.floor(parsedLimit), 50)
      : 50;
    const where = { status: 'online' };
    if (params.filter === 'urgent') where.urgent = true;

    const res = await db.collection('activities').where(where).limit(limit).get();
    const rows = (res.data || [])
      .slice()
      .sort((a, b) => toTimestamp(b.createdAt) - toTimestamp(a.createdAt));
    const activities = rows.map(toActivityDTO);
    const stats = {
      activityCount: activities.length,
      registrationCount: activities.reduce((sum, item) => sum + item.enrolled, 0),
      remainingQuota: activities.reduce((sum, item) => sum + item.left, 0)
    };

    return respond(event, { code: 200, data: { activities, stats } });
  } catch (err) {
    console.error('[http_activities] Error:', err);
    return respond(event, { code: 500, msg: '服务器错误', data: null });
  }
};
