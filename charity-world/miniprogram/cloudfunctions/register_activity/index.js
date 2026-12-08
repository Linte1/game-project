// cloudfunctions/register_activity/index.js
// 小程序报名云函数 —— 校验名额 + 防止重复报名 + 写入报名表

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { activityId, phone, nickname } = event;

  if (!activityId) {
    return { code: 400, msg: '缺少活动ID' };
  }

  try {
    // 1. 查询活动
    const activityRes = await db.collection('activities').doc(activityId).get();
    const activity = activityRes.data;

    if (!activity) {
      return { code: 404, msg: '活动不存在' };
    }
    if (activity.status === 'cancelled') {
      return { code: 400, msg: '活动已取消' };
    }

    // 2. 防重复报名
    const existRes = await db.collection('registrations')
      .where({ openid, activityId, status: _.nin(['cancelled']) })
      .get();
    if (existRes.data.length > 0) {
      return { code: 400, msg: '您已报名此活动，请勿重复报名' };
    }

    // 3. 名额校验
    const currentCount = activity.enrolledCount || 0;
    const maxCount = activity.maxQuota || 999;
    if (currentCount >= maxCount) {
      return { code: 400, msg: '名额已满' };
    }

    // 4. 事务：写报名 + 更新活动计数（避免并发超卖）
    const transaction = await db.startTransaction();
    try {
      await transaction.collection('registrations').add({
        data: {
          openid,
          activityId,
          phone: phone || '',
          nickname: nickname || '',
          status: 'registered', // registered | checked_in | completed | cancelled
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      });
      await transaction.collection('activities').doc(activityId).update({
        data: {
          enrolledCount: _.inc(1),
          updatedAt: db.serverDate()
        }
      });
      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }

    return {
      code: 200,
      msg: '报名成功',
      data: {
        activityId,
        activityTitle: activity.title,
        date: activity.date,
        time: activity.time
      }
    };
  } catch (err) {
    console.error('[register_activity] Error:', err);
    return { code: 500, msg: '服务器错误，请稍后重试', error: err.message };
  }
};
