// cloudfunctions/remind_activities/index.js
// 定时任务：每天早上扫描次日有活动且已报名的志愿者，发送订阅消息提醒。
// 需要先在公众平台申请「活动开始提醒」订阅消息模板，并把模板 ID 配到环境变量 REMIND_TEMPLATE_ID。
// 未配置模板 ID 时函数直接返回，不影响任何业务。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const TEMPLATE_ID = process.env.REMIND_TEMPLATE_ID || '';

function dateText(offsetDays) {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function getAll(collectionName, where) {
  const rows = [];
  while (true) {
    const res = await db.collection(collectionName)
      .where(where)
      .skip(rows.length)
      .limit(100)
      .get();
    const batch = res.data || [];
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

exports.main = async () => {
  if (!TEMPLATE_ID) {
    return { code: 200, msg: '未配置订阅消息模板，跳过提醒', data: null };
  }

  const targetDate = dateText(1);
  try {
    const activities = await getAll('activities', { status: 'online', date: targetDate });
    if (!activities.length) {
      return { code: 200, msg: '次日没有活动', data: { sent: 0 } };
    }

    const activityMap = new Map(activities.map(item => [item._id, item]));
    const registrations = await getAll('registrations', {
      activityId: _.in(activities.map(item => item._id)),
      status: 'registered',
      reminderSent: _.neq(true)
    });

    let sent = 0;
    for (const record of registrations) {
      const activity = activityMap.get(record.activityId);
      if (!activity) continue;
      try {
        await cloud.openapi.subscribeMessage.send({
          touser: record.openid,
          templateId: TEMPLATE_ID,
          page: `pages/detail/detail?id=${activity._id}`,
          miniprogramState: 'formal',
          data: {
            thing1: { value: String(activity.title || '公益活动').slice(0, 20) },
            time2: { value: `${activity.date} ${activity.time}`.slice(0, 32) },
            thing3: { value: String(activity.location || '详见活动页').slice(0, 20) }
          }
        });
        sent += 1;
        await db.collection('registrations').doc(record._id).update({
          data: { reminderSent: true, reminderAt: db.serverDate() }
        });
      } catch (err) {
        console.warn('[remind_activities] 发送失败:', record._id, err);
      }
    }

    return { code: 200, msg: '提醒已处理', data: { targetDate, total: registrations.length, sent } };
  } catch (err) {
    console.error('[remind_activities] Error:', err);
    return { code: 500, msg: '提醒任务执行失败', data: null };
  }
};
