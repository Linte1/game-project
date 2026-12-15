// cloudfunctions/save_user_profile/index.js
// 保存用户头像和昵称到 users 集合，以 openid 为文档 _id。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  if (!openid) return { code: 401, msg: '请先登录', data: null };

  const nickName = typeof event.nickName === 'string' ? event.nickName.trim() : '';
  const avatarUrl = typeof event.avatarUrl === 'string' ? event.avatarUrl.trim() : '';
  // 城市用于首页「我的城市」优先展示，最长 20 字
  const city = typeof event.city === 'string' ? event.city.trim().slice(0, 20) : '';

  if (!nickName && !avatarUrl) {
    return { code: 400, msg: '资料内容不能为空', data: null };
  }

  const now = new Date();
  const data = {
    nickName,
    avatarUrl,
    city,
    updatedAt: now
  };

  try {
    await db.collection('users').doc(openid).set({ data });
    return {
      code: 200,
      data: { nickName, avatarUrl, city }
    };
  } catch (err) {
    console.error('[save_user_profile] Error:', err);
    return { code: 500, msg: '保存资料失败', data: null };
  }
};
