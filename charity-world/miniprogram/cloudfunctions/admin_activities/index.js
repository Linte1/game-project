// cloudfunctions/admin_activities/index.js
// 初赛最小管理闭环：活动发布、审核上线、报名名单导出。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

function isAdmin(openid) {
  return String(process.env.ADMIN_OPENIDS || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .includes(openid);
}

async function getAll(collectionName, where) {
  const rows = [];
  while (true) {
    const res = await db.collection(collectionName)
      .where(where || {})
      .skip(rows.length)
      .limit(100)
      .get();
    const batch = res.data || [];
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

function toTimestamp(value) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function toText(value, maxLength) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .slice(0, maxLength);
}

function normalizeActivity(input) {
  const source = input && typeof input === 'object' ? input : {};
  const data = {
    title: toText(source.title, 80),
    category: toText(source.category, 20),
    organizer: toText(source.organizer, 80),
    date: toText(source.date, 10),
    time: toText(source.time, 50),
    province: toText(source.province, 30),
    city: toText(source.city, 30),
    desc: toText(source.desc, 2000),
    phone: toText(source.phone, 30),
    urgent: source.urgent === true
  };
  const requiredFields = [
    ['title', '活动名称'],
    ['category', '活动分类'],
    ['organizer', '主办方'],
    ['date', '活动日期'],
    ['time', '活动时间'],
    ['province', '所在省份'],
    ['city', '所在城市'],
    ['desc', '活动说明']
  ];
  for (const [key, label] of requiredFields) {
    if (!data[key]) return { error: `请填写${label}` };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    return { error: '活动日期格式不正确' };
  }
  const parsedDate = new Date(`${data.date}T00:00:00Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== data.date) {
    return { error: '活动日期不正确' };
  }

  const address = toText(source.address, 200);
  if (!address) return { error: '请填写详细活动地点' };

  const maxQuota = Number(source.maxQuota);
  if (!Number.isInteger(maxQuota) || maxQuota < 1 || maxQuota > 10000) {
    return { error: '招募人数需为 1 至 10000 的整数' };
  }
  data.maxQuota = maxQuota;
  data.location = { address };

  const latText = toText(source.lat, 30);
  const lngText = toText(source.lng, 30);
  if ((latText && !lngText) || (!latText && lngText)) {
    return { error: '纬度和经度需同时填写' };
  }
  if (latText && lngText) {
    const lat = Number(latText);
    const lng = Number(lngText);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return { error: '活动坐标不正确' };
    }
    data.location.lat = lat;
    data.location.lng = lng;
  }

  return { data };
}

function toAdminActivity(activity) {
  const location = activity.location && typeof activity.location === 'object'
    ? activity.location
    : { address: String(activity.location || '') };
  return {
    id: activity._id,
    title: activity.title || '',
    category: activity.category || '',
    organizer: activity.organizer || '',
    date: activity.date || '',
    time: activity.time || '',
    province: activity.province || '',
    city: activity.city || '',
    location: location.address || '',
    maxQuota: Number(activity.maxQuota) || 0,
    enrolled: Number(activity.enrolledCount) || 0,
    status: activity.status || 'pending',
    createdAt: activity.createdAt || null
  };
}

function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Date(date.getTime() + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
}

function csvCell(value) {
  let text = String(value === undefined || value === null ? '' : value);
  // 防止昵称等用户输入在表格软件中被当作公式执行
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function getUserMap(records) {
  const openids = [...new Set(records.map(item => item.openid).filter(Boolean))];
  const users = [];
  for (let index = 0; index < openids.length; index += 20) {
    const res = await db.collection('users')
      .where({ _id: _.in(openids.slice(index, index + 20)) })
      .limit(100)
      .get();
    users.push(...(res.data || []));
  }
  return new Map(users.map(item => [item._id, item]));
}

// 退出登录只清除资料、OpenID 不变，因此还需校验资料是否仍然存在
async function hasProfile(openid) {
  try {
    const res = await db.collection('users').doc(openid).get();
    const profile = res.data || {};
    return Boolean(profile.nickName || profile.avatarUrl);
  } catch (err) {
    return false;
  }
}

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  if (!openid) return { code: 401, msg: '请先登录', data: null };

  const action = String(event.action || '');
  const profileReady = await hasProfile(openid);
  if (action === 'checkAccess') {
    return { code: 200, data: { isAdmin: profileReady && isAdmin(openid) } };
  }
  if (!isAdmin(openid)) return { code: 403, msg: '暂无活动管理权限', data: null };
  if (!profileReady) {
    return { code: 401, msg: '请先在「我的」设置头像昵称', data: null };
  }

  try {
    if (action === 'list') {
      const rows = await getAll('activities');
      rows.sort((a, b) => toTimestamp(b.createdAt) - toTimestamp(a.createdAt));
      return { code: 200, data: { activities: rows.map(toAdminActivity) } };
    }

    if (action === 'create') {
      const normalized = normalizeActivity(event.activity);
      if (normalized.error) return { code: 400, msg: normalized.error, data: null };
      const now = db.serverDate();
      const res = await db.collection('activities').add({
        data: {
          ...normalized.data,
          status: 'pending',
          enrolledCount: 0,
          createdBy: openid,
          createdAt: now,
          updatedAt: now
        }
      });
      return { code: 200, msg: '活动已提交审核', data: { activityId: res._id } };
    }

    if (action === 'approve') {
      const activityId = toText(event.activityId, 100);
      if (!activityId) return { code: 400, msg: '缺少活动ID', data: null };
      const now = db.serverDate();
      const res = await db.collection('activities')
        .where({ _id: activityId, status: 'pending' })
        .update({
          data: {
            status: 'online',
            reviewedBy: openid,
            reviewedAt: now,
            updatedAt: now
          }
        });
      if (!res.stats || res.stats.updated !== 1) {
        return { code: 409, msg: '活动不存在或已完成审核，请刷新', data: null };
      }
      return { code: 200, msg: '活动已审核上线', data: { activityId } };
    }

    if (action === 'exportRegistrations') {
      const activityId = toText(event.activityId, 100);
      if (!activityId) return { code: 400, msg: '缺少活动ID', data: null };
      const activityRes = await db.collection('activities')
        .where({ _id: activityId })
        .limit(1)
        .get();
      const activity = activityRes.data[0];
      if (!activity) return { code: 404, msg: '活动不存在', data: null };

      const records = await getAll('registrations', { activityId });
      records.sort((a, b) => toTimestamp(a.createdAt) - toTimestamp(b.createdAt));
      const userMap = await getUserMap(records);
      const statusText = {
        registered: '已报名',
        checked_in: '已签到',
        cancelled: '已取消'
      };
      const lines = [
        ['序号', '昵称', '城市', '报名状态', '报名时间', '签到时间', '证书编号'].map(csvCell).join(',')
      ];
      records.forEach((record, index) => {
        const profile = userMap.get(record.openid) || {};
        lines.push([
          index + 1,
          profile.nickName || '未设置昵称',
          profile.city || '',
          statusText[record.status] || record.status || '',
          formatDateTime(record.registeredAt || record.createdAt),
          formatDateTime(record.checkinAt),
          record.certificateNo || ''
        ].map(csvCell).join(','));
      });

      const safeTitle = String(activity.title || '活动')
        .replace(/[\\/:*?"<>|]/g, '_')
        .slice(0, 40);
      return {
        code: 200,
        data: {
          fileName: `${safeTitle}-报名名单.csv`,
          content: `\uFEFF${lines.join('\r\n')}`,
          total: records.length
        }
      };
    }

    return { code: 400, msg: '不支持的管理操作', data: null };
  } catch (err) {
    console.error(`[admin_activities] ${action} error:`, err);
    return { code: 500, msg: '服务器错误，请稍后重试', data: null };
  }
};
