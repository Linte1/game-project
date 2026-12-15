// cloudfunctions/register_activity/index.js
// 小程序报名：事务内校验活动、报名记录和名额，并同步更新活动计数。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

function toCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function isConflictError(err) {
  const message = `${(err && (err.errMsg || err.message)) || ''}`;
  return /conflict|duplicate|already exists?|事务冲突|记录已存在|重复/i.test(message);
}

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  const { activityId } = event;

  if (!openid) return { code: 401, msg: '请先登录', data: null };
  if (!activityId) return { code: 400, msg: '缺少活动ID', data: null };

  // 退出登录（清除资料）后不再允许新报名，需先在「我的」重新设置头像昵称
  try {
    const userRes = await db.collection('users').doc(openid).get();
    const profile = userRes.data || {};
    if (!profile.nickName && !profile.avatarUrl) {
      return { code: 401, msg: '请先在「我的」设置头像昵称后再报名', data: null };
    }
  } catch (err) {
    return { code: 401, msg: '请先在「我的」设置头像昵称后再报名', data: null };
  }

  const registrationId = `${activityId}_${openid}`;

  try {
    const transaction = await db.startTransaction();
    try {
      const activityRes = await transaction.collection('activities')
        .where({ _id: activityId })
        .limit(1)
        .get();
      const activity = activityRes.data[0];
      if (!activity) {
        await transaction.rollback();
        return { code: 404, msg: '活动不存在', data: null };
      }
      if (activity.status !== 'online') {
        await transaction.rollback();
        return { code: 400, msg: '活动未开放报名', data: null };
      }

      const registrationRes = await transaction.collection('registrations')
        .where({ _id: registrationId })
        .limit(1)
        .get();
      const existing = registrationRes.data[0];
      if (existing && (existing.openid !== openid || existing.status !== 'cancelled')) {
        await transaction.rollback();
        return { code: 409, msg: '您已报名此活动，请勿重复报名', data: null };
      }

      if (toCount(activity.enrolledCount) >= toCount(activity.maxQuota)) {
        await transaction.rollback();
        return { code: 400, msg: '名额已满', data: null };
      }

      if (existing) {
        await transaction.collection('registrations').doc(registrationId).update({
          data: {
            status: 'registered',
            registeredAt: db.serverDate(),
            cancelledAt: null,
            checkinAt: null,
            checkinMethod: null,
            updatedAt: db.serverDate()
          }
        });
      } else {
        await transaction.collection('registrations').add({
          data: {
            _id: registrationId,
            openid,
            activityId,
            status: 'registered',
            createdAt: db.serverDate(),
            updatedAt: db.serverDate(),
            registeredAt: db.serverDate(),
            cancelledAt: null,
            checkinAt: null
          }
        });
      }

      await transaction.collection('activities').doc(activityId).update({
        data: {
          enrolledCount: _.inc(1),
          updatedAt: db.serverDate()
        }
      });
      await transaction.commit();

      return {
        code: 200,
        msg: '报名成功',
        data: { registrationId, activityId }
      };
    } catch (err) {
      try {
        await transaction.rollback();
      } catch (rollbackErr) {
        console.error('[register_activity] Rollback error:', rollbackErr);
      }
      if (isConflictError(err)) {
        return { code: 409, msg: '您已报名此活动，请勿重复报名', data: null };
      }
      throw err;
    }
  } catch (err) {
    console.error('[register_activity] Error:', err);
    return { code: 500, msg: '服务器错误，请稍后重试', data: null };
  }
};
