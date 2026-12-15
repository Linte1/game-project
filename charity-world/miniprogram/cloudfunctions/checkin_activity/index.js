// cloudfunctions/checkin_activity/index.js
// 用户确认签到：在事务内校验报名归属、活动状态与报名状态。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

function isConflictError(err) {
  const message = `${(err && (err.errMsg || err.message)) || ''}`;
  return /conflict|事务冲突|状态冲突/i.test(message);
}

// 证书编号：XXH-签到日期-报名ID后4位，签到成功时一次性生成并固化
function buildCertificateNo(registrationId) {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const tail = String(registrationId || '')
    .slice(-4)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
  return `XXH-${y}${m}${d}-${tail || '0000'}`;
}

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  const { registrationId } = event;
  const checkinCode = String(event.code || '').trim();

  if (!openid) return { code: 401, msg: '请先登录', data: null };
  if (!registrationId) return { code: 400, msg: '缺少报名记录ID', data: null };

  try {
    const transaction = await db.startTransaction();
    try {
      const registrationRes = await transaction.collection('registrations')
        .where({ _id: registrationId })
        .limit(1)
        .get();
      const registration = registrationRes.data[0];
      if (!registration) {
        await transaction.rollback();
        return { code: 404, msg: '报名记录不存在', data: null };
      }
      if (registration.openid !== openid) {
        await transaction.rollback();
        return { code: 403, msg: '无权操作', data: null };
      }
      if (registration.status === 'checked_in') {
        await transaction.rollback();
        return {
          code: 200,
          msg: '已签到',
          data: {
            registrationId,
            activityId: registration.activityId,
            status: 'checked_in',
            checkinAt: registration.checkinAt || null,
            certificateNo: registration.certificateNo || ''
          }
        };
      }
      if (registration.status === 'cancelled') {
        await transaction.rollback();
        return { code: 400, msg: '报名已取消，无法签到', data: null };
      }
      if (registration.status !== 'registered') {
        await transaction.rollback();
        return { code: 400, msg: '当前状态无法签到', data: null };
      }

      const activityRes = await transaction.collection('activities')
        .where({ _id: registration.activityId })
        .limit(1)
        .get();
      const activity = activityRes.data[0];
      if (!activity || activity.status !== 'online') {
        await transaction.rollback();
        return { code: 404, msg: '活动不存在或已下线', data: null };
      }

      // 活动配置了签到码则必须校验，防止不在现场也能签到
      const activityCode = String(activity.checkinCode || '').trim();
      if (activityCode) {
        if (!checkinCode) {
          await transaction.rollback();
          return { code: 400, msg: '请输入现场签到码', data: null };
        }
        if (activityCode !== checkinCode) {
          await transaction.rollback();
          return { code: 403, msg: '签到码不正确，请向组织者确认', data: null };
        }
      }

      const certificateNo = buildCertificateNo(registrationId);
      await transaction.collection('registrations').doc(registrationId).update({
        data: {
          status: 'checked_in',
          checkinAt: db.serverDate(),
          checkinMethod: activityCode ? 'code_verified' : 'user_confirm',
          certificateNo,
          updatedAt: db.serverDate()
        }
      });
      await transaction.commit();

      return {
        code: 200,
        msg: '签到成功',
        data: {
          registrationId,
          activityId: registration.activityId,
          status: 'checked_in',
          certificateNo
        }
      };
    } catch (err) {
      try {
        await transaction.rollback();
      } catch (rollbackErr) {
        console.error('[checkin_activity] Rollback error:', rollbackErr);
      }
      if (isConflictError(err)) {
        return { code: 409, msg: '报名状态已变化，请刷新后重试', data: null };
      }
      throw err;
    }
  } catch (err) {
    console.error('[checkin_activity] Error:', err);
    return { code: 500, msg: '签到失败，请稍后重试', data: null };
  }
};
