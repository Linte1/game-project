// cloudfunctions/http_activities/index.js
// 供网站端调用的 HTTP 云函数 —— 获取公益活动列表
// 微信云开发支持 HTTP 触发：https://developers.weixin.qq.com/miniprogram/dev/wxcloud/guide/http-trigger.html

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const { id, limit = 50, filter = 'all' } = event.queryStringParameters || event;

  try {
    // 单个活动详情
    if (id) {
      const res = await db.collection('activities').doc(id).get();
      return {
        code: 200,
        data: res.data
      };
    }

    // 活动列表（支持筛选）
    let where = { status: _.in(['online', 'warm', 'cool']) };
    if (filter === 'urgent') {
      where = { ...where, urgent: true };
    }
    // 按创建时间倒序
    const res = await db.collection('activities')
      .where(where)
      .orderBy('createdAt', 'desc')
      .limit(Number(limit))
      .get();

    return {
      code: 200,
      data: res.data,
      total: res.data.length
    };
  } catch (err) {
    console.error('[http_activities] Error:', err);
    return {
      code: 500,
      msg: '服务器错误',
      error: err.message
    };
  }
};
