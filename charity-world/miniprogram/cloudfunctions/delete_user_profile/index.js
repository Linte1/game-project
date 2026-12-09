// cloudfunctions/delete_user_profile/index.js
// 删除当前用户的云端资料（users 集合），用于退出登录。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async () => {
  const wxContext = cloud.getWXContext() || {};
  const openid = wxContext.OPENID;
  if (!openid) return { code: 401, msg: '请先登录', data: null };

  try {
    await db.collection('users').doc(openid).remove();
    return { code: 200, data: { openid, deleted: true } };
  } catch (err) {
    // 文档不存在时也视为成功
    const message = err && err.errMsg ? err.errMsg : String(err);
    if (message.includes('not exist') || message.includes('不存在')) {
      return { code: 200, data: { openid, deleted: true } };
    }
    console.error('[delete_user_profile] Error:', err);
    return { code: 500, msg: '删除资料失败', data: null };
  }
};
