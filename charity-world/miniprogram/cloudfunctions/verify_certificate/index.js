// cloudfunctions/verify_certificate/index.js
// 证书真伪核验：按证书编号查询云端签到记录，返回脱敏后的持证信息。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

function maskName(name) {
  const value = String(name || '').trim();
  if (!value) return '匿名志愿者';
  if (value.length === 1) return value;
  if (value.length === 2) return `${value[0]}*`;
  return `${value[0]}${'*'.repeat(Math.min(3, value.length - 2))}${value[value.length - 1]}`;
}

function calcHours(timeText) {
  const match = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(String(timeText || ''));
  if (!match) return 0;
  const minutes = (Number(match[3]) * 60 + Number(match[4])) - (Number(match[1]) * 60 + Number(match[2]));
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 10) / 10;
}

exports.main = async (event = {}) => {
  const code = String(event.code || '').trim().toUpperCase();

  if (!code) return { code: 400, msg: '请输入证书编号', data: null };
  if (!/^XXH-\d{8}-[0-9A-Z]{4}$/.test(code)) {
    return { code: 400, msg: '证书编号格式应为 XXH-日期-后4位', data: null };
  }

  try {
    const regRes = await db.collection('registrations')
      .where({ certificateNo: code })
      .limit(1)
      .get();
    const record = regRes.data[0];

    if (!record || record.status !== 'checked_in') {
      return { code: 200, msg: '未查询到该证书', data: { valid: false } };
    }

    let activity = null;
    try {
      const activityRes = await db.collection('activities').doc(record.activityId).get();
      activity = activityRes.data || null;
    } catch (e) {
      activity = null;
    }

    let holder = '';
    try {
      const userRes = await db.collection('users').doc(record.openid).get();
      holder = (userRes.data && userRes.data.nickName) || '';
    } catch (e) {
      holder = '';
    }

    return {
      code: 200,
      data: {
        valid: true,
        certificateNo: code,
        holder: maskName(holder),
        activityTitle: (activity && activity.title) || '公益活动',
        organizer: (activity && activity.organizer) || '星心汇',
        date: (activity && activity.date) || '',
        time: (activity && activity.time) || '',
        hours: calcHours(activity && activity.time),
        checkinMethod: record.checkinMethod === 'code_verified' ? '现场签到码核销' : '活动签到',
        issuedAt: record.checkinAt || null
      }
    };
  } catch (err) {
    console.error('[verify_certificate] Error:', err);
    return { code: 500, msg: '核验失败，请稍后重试', data: null };
  }
};
