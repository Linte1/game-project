// cloudfunctions/checkin_activity/index.js
// 现场签到云函数 —— LBS 位置校验（500米范围内视为到场）

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

/** 计算两点间距离（米）—— Haversine 公式 */
function calcDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000; // 地球半径（米）
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng/2)**2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { registrationId, latitude, longitude } = event;

  if (!registrationId || latitude == null || longitude == null) {
    return { code: 400, msg: '参数不完整' };
  }

  try {
    // 1. 查报名记录
    const regRes = await db.collection('registrations').doc(registrationId).get();
    const reg = regRes.data;

    if (!reg || reg.openid !== openid) {
      return { code: 403, msg: '无权操作' };
    }
    if (reg.status === 'checked_in') {
      return { code: 400, msg: '已签到，请勿重复' };
    }
    if (reg.status !== 'registered') {
      return { code: 400, msg: '当前状态无法签到' };
    }

    // 2. 查活动地点
    const actRes = await db.collection('activities').doc(reg.activityId).get();
    const activity = actRes.data;

    if (!activity || !activity.location) {
      return { code: 400, msg: '活动地点信息缺失' };
    }

    // 3. LBS 校验
    const actLat = activity.location.lat;
    const actLng = activity.location.lng;
    const distance = calcDistance(latitude, longitude, actLat, actLng);

    if (distance > 500) {
      return {
        code: 400,
        msg: `距离活动地点还有 ${Math.round(distance)} 米，请到达现场后再签到`,
        data: { distance: Math.round(distance) }
      };
    }

    // 4. 更新签到状态
    await db.collection('registrations').doc(registrationId).update({
      data: {
        status: 'checked_in',
        checkinAt: db.serverDate(),
        checkinLocation: { lat: latitude, lng: longitude },
        updatedAt: db.serverDate()
      }
    });

    return {
      code: 200,
      msg: '签到成功！',
      data: { distance: Math.round(distance) }
    };
  } catch (err) {
    console.error('[checkin_activity] Error:', err);
    return { code: 500, msg: '签到失败，请稍后重试' };
  }
};
