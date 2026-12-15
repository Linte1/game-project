// cloudfunctions/my_registrations/index.js
// 查询当前用户的全部报名记录，并合并公开状态与活动信息。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

async function getAll(collectionName, where) {
  const rows = [];
  while (true) {
    const res = await db.collection(collectionName)
      .where(where)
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

exports.main = async () => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  if (!openid) return { code: 401, msg: '请先登录', data: null };

  try {
    const records = await getAll('registrations', { openid });
    records.sort((a, b) => toTimestamp(b.createdAt) - toTimestamp(a.createdAt));

    const activityIds = [...new Set(records.map(item => item.activityId).filter(Boolean))];
    const activities = activityIds.length
      ? await getAll('activities', { _id: _.in(activityIds) })
      : [];
    const activityMap = new Map(activities.map(item => [item._id, item]));

    const registrations = records.map(record => {
      const activity = activityMap.get(record.activityId);
      const activityAvailable = Boolean(activity && activity.status === 'online');
      const location = activity && activity.location && typeof activity.location === 'object'
        ? activity.location
        : {};

      return {
        id: record._id,
        activityId: record.activityId,
        activityTitle: activityAvailable ? (activity.title || '') : '活动已删除或不可用',
        date: activity ? (activity.date || '') : '',
        time: activity ? (activity.time || '') : '',
        location: typeof location.address === 'string' ? location.address : '',
        status: record.status,
        activityAvailable,
        certificateNo: record.certificateNo || '',
        checkinMethod: record.checkinMethod || '',
        registeredAt: record.registeredAt || record.createdAt || null,
        checkinAt: record.checkinAt || null,
        cancelledAt: record.cancelledAt || null
      };
    });

    const stats = {
      totalRecords: registrations.length,
      activeCount: records.filter(item => item.status === 'registered' || item.status === 'checked_in').length,
      checkedInCount: records.filter(item => item.status === 'checked_in').length,
      cancelledCount: records.filter(item => item.status === 'cancelled').length
    };

    // 查询并返回用户资料（若已设置）
    let userInfo = null;
    try {
      const userRes = await db.collection('users').doc(openid).get();
      if (userRes.data) {
        userInfo = {
          nickName: userRes.data.nickName || '',
          avatarUrl: userRes.data.avatarUrl || '',
          city: userRes.data.city || ''
        };
      }
    } catch (e) {
      // 用户尚未设置资料时忽略
    }

    return { code: 200, data: { registrations, stats, userInfo } };
  } catch (err) {
    console.error('[my_registrations] Error:', err);
    return { code: 500, msg: '获取报名记录失败', data: null };
  }
};
