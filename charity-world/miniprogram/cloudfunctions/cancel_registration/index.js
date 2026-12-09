// cloudfunctions/cancel_registration/index.js
// 取消本人报名：幂等更新报名记录，并在需要时同步扣减活动人数。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

function isConflictError(err) {
  const message = `${(err && (err.errMsg || err.message)) || ''}`;
  return /conflict|事务冲突|状态冲突/i.test(message);
}

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  const { registrationId } = event;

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
      if (registration.status === 'cancelled') {
        await transaction.rollback();
        return {
          code: 200,
          msg: '已取消报名',
          data: { registrationId, activityId: registration.activityId, status: 'cancelled' }
        };
      }
      if (registration.status === 'checked_in') {
        await transaction.rollback();
        return { code: 400, msg: '已签到，无法取消报名', data: null };
      }
      if (registration.status !== 'registered') {
        await transaction.rollback();
        return { code: 400, msg: '当前状态无法取消', data: null };
      }

      const activityRes = await transaction.collection('activities')
        .where({ _id: registration.activityId })
        .limit(1)
        .get();
      const activity = activityRes.data[0];
      const enrolledCount = activity ? Number(activity.enrolledCount) : 0;

      await transaction.collection('registrations').doc(registrationId).update({
        data: {
          status: 'cancelled',
          cancelledAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      });

      if (activity && Number.isFinite(enrolledCount) && enrolledCount > 0) {
        await transaction.collection('activities').doc(registration.activityId).update({
          data: {
            enrolledCount: _.inc(-1),
            updatedAt: db.serverDate()
          }
        });
      }
      await transaction.commit();

      return {
        code: 200,
        msg: '取消报名成功',
        data: { registrationId, activityId: registration.activityId, status: 'cancelled' }
      };
    } catch (err) {
      try {
        await transaction.rollback();
      } catch (rollbackErr) {
        console.error('[cancel_registration] Rollback error:', rollbackErr);
      }
      if (isConflictError(err)) {
        return { code: 409, msg: '报名状态已变化，请刷新后重试', data: null };
      }
      throw err;
    }
  } catch (err) {
    console.error('[cancel_registration] Error:', err);
    return { code: 500, msg: '取消报名失败，请稍后重试', data: null };
  }
};
