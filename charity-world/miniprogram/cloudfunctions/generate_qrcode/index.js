// cloudfunctions/generate_qrcode/index.js
// 生成小程序参数二维码 —— 供网站端调用，实现扫码跳转活动详情页

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const { activityId, page = 'pages/detail/detail' } = event;

  if (!activityId) {
    return { code: 400, msg: '缺少活动ID' };
  }

  try {
    // 生成带活动 ID 的小程序参数码
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: `id=${activityId}`,   // 参数（最多 32 字符）
      page,                          // 落地页
      width: 220,                    // 二维码尺寸
      checkPath: false,              // 不校验落地页是否存在（开发阶段方便调试）
      envVersion: 'preview'          // develop | trial | release
    });

    // 返回 base64（供网站端生成图片）
    // result.buffer 是二维码图片的二进制数据
    const base64 = result.buffer.toString('base64');

    return {
      code: 200,
      data: {
        base64: `data:image/png;base64,${base64}`,
        activityId,
        page
      }
    };
  } catch (err) {
    console.error('[generate_qrcode] Error:', err);
    return {
      code: 500,
      msg: '生成二维码失败',
      error: err.message
    };
  }
};
