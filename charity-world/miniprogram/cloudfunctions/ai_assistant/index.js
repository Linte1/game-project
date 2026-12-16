// cloudfunctions/ai_assistant/index.js
// 星心助手：小程序功能引导问答。
// 命中内置知识库直接回答（零成本、秒回）；未命中且配置了大模型 Key 时，交给大模型补充。

const https = require('https');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const MAX_HISTORY = 6; // 最近 3 轮（一问一答算一轮）
const LLM_TIMEOUT = 12000;
const SUGGESTIONS = ['怎么报名活动', '签到码在哪里填', '证书怎么下载', '定位怎么用'];

const KNOWLEDGE = [
  {
    keys: ['报名', '参加活动', '怎么加入', '想参加'],
    answer: '报名分三步：\n1. 在首页或「公益活动」页选中活动；\n2. 进入详情页点底部「立即报名」，首次会提示设置头像或昵称；\n3. 报名成功后到「待办」查看，活动当天可现场签到。'
  },
  {
    keys: ['签到', '签到码', '打卡', '到场'],
    answer: '签到流程：活动当天到场后，打开「待办」找到这条报名记录，点「签到」，输入组织者提供的 6 位签到码即可。签到成功后志愿时长会自动累计。'
  },
  {
    keys: ['证书', '证明', '核验', '编号'],
    answer: '完成签到后可在「待办」里领取电子证书，支持保存到手机相册。证书带唯一编号，任何人可以在「我的 → 证书核验」输入编号查询真伪。'
  },
  {
    keys: ['取消报名', '退报', '去不了', '取消'],
    answer: '在「待办」找到对应报名记录，点「取消报名」即可，名额会立即释放给其他人。活动开始后一般不再支持自行取消，可联系组织者。'
  },
  {
    keys: ['时长', '小时', '等级', '星级', '见习', '金牌'],
    answer: '志愿时长按签到活动的时长累计：见习志愿者 0 小时起，一星 10 小时、二星 30 小时、三星 60 小时、金牌 100 小时。「我的」页可以看到当前进度。'
  },
  {
    keys: ['定位', '城市', '附近', '本地', '地区'],
    answer: '在「我的 → 更新 → 城市」旁点「定位」，允许位置权限后会自动填上你所在的城市，也可以手动选择。首页会默认展示「我的城市」的活动；本地暂时没有活动时，会提示并展示其他地区的活动。'
  },
  {
    keys: ['登录', '头像', '昵称', '资料', '退出'],
    answer: '点「我的 → 登录」设置头像和昵称即完成登录，记录与你的微信账号绑定。退出登录只会清除云端头像昵称，重新设置后历史报名记录会自动恢复。'
  },
  {
    keys: ['官网', '网站', '地球', '网页'],
    answer: '「我的 → 星心汇官网」可以复制官网链接，在浏览器打开后能看到全国公益活动分布的地球地图，点光点可以查看各地区活动。'
  },
  {
    keys: ['搜索', '查找', '筛选', '关键词'],
    answer: '「公益活动」页顶部有搜索框，输入活动名称、地点或关键词即可筛选；首页也可以按日期、类型、城市快速浏览。'
  },
  {
    keys: ['导航', '地图', '电话', '地址', '怎么去'],
    answer: '进入活动详情页，「地点」一行可以点开直接调用地图导航，右侧电话图标可以一键拨打组织者电话。'
  },
  {
    keys: ['名额', '已满', '报满', '满了'],
    answer: '每个活动都有名额上限，剩余名额会显示在卡片和详情页。显示「已满」后无法继续报名，可以先看看其他活动或稍后再来。'
  },
  {
    keys: ['你是谁', '能做什么', '怎么用', '帮助'],
    answer: '我是小Q，星心汇的公益小助手，负责带你把小程序用起来：报名、签到、证书、志愿时长、定位与城市、官网入口都可以问我，直接说你想做什么就行。'
  }
];

const FALLBACK = '这个问题我还没学会。你可以问我：怎么报名、签到码怎么填、证书在哪下载、定位怎么用，或者去「我的 → 我的报名与待办」自己看看。';

const SYSTEM_PROMPT = [
  '你是「小Q」，星心汇公益志愿小程序的智能助手，只回答与这个小程序相关的使用问题。',
  '回答要求：中文、口语化、分步骤、尽量不超过 120 字；不要编造小程序里没有的功能；不确定时引导用户去「我的 → 我的报名与待办」。',
  '小程序已知功能：',
  ...KNOWLEDGE.map(item => `- ${item.answer.replace(/\n/g, ' ')}`)
].join('\n');

// 关键词打分：命中越长的关键词权重越高
function matchKnowledge(question) {
  const text = String(question || '').toLowerCase();
  let best = null;
  KNOWLEDGE.forEach(entry => {
    const score = entry.keys.reduce((sum, key) => (text.indexOf(key) >= 0 ? sum + key.length : sum), 0);
    if (score > 0 && (!best || score > best.score)) {
      best = { entry, score };
    }
  });
  return best && best.score >= 2 ? best.entry : null;
}

function callLLM(apiKey, baseUrl, model, messages) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(`${String(baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '')}/chat/completions`);
    } catch (err) {
      reject(err);
      return;
    }

    const body = JSON.stringify({
      model,
      messages,
      temperature: 0.5,
      max_tokens: 500,
      stream: false
    });

    const req = https.request({
      hostname: url.hostname,
      port: url.port || 443,
      path: `${url.pathname}${url.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        Authorization: `Bearer ${apiKey}`
      }
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try {
          const payload = JSON.parse(raw);
          const content = payload && payload.choices && payload.choices[0] &&
            payload.choices[0].message && payload.choices[0].message.content;
          if (content) {
            resolve(String(content).trim());
          } else {
            reject(new Error(`大模型返回异常：${raw.slice(0, 200)}`));
          }
        } catch (err) {
          reject(err);
        }
      });
    });

    req.setTimeout(LLM_TIMEOUT, () => req.destroy(new Error('大模型响应超时')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function reply(answer, source) {
  return { code: 200, msg: 'OK', data: { answer, source, suggestions: SUGGESTIONS } };
}

// 只保留最近几轮（一问一答算一轮），并保证以用户提问开头，避免模型串题
function trimHistory(messages) {
  const list = messages
    .filter(item => item && item.content)
    .map(item => ({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: String(item.content).slice(0, 500)
    }));

  const trimmed = list.slice(-MAX_HISTORY);
  while (trimmed.length && trimmed[0].role !== 'user') {
    trimmed.shift();
  }
  return trimmed;
}

exports.main = async (event = {}) => {
  const messages = Array.isArray(event.messages) ? event.messages : [];
  const history = trimHistory(messages);

  const lastUser = history.filter(item => item.role === 'user').pop();
  const question = (lastUser && lastUser.content || '').trim();
  if (!question) {
    return { code: 400, msg: '请输入问题', data: null };
  }

  const hit = matchKnowledge(question);
  if (hit) return reply(hit.answer, 'kb');

  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return reply(FALLBACK, 'kb');

  try {
    const answer = await callLLM(
      apiKey,
      process.env.LLM_BASE_URL || 'https://api.deepseek.com',
      process.env.LLM_MODEL || 'deepseek-chat',
      [{ role: 'system', content: SYSTEM_PROMPT }, ...history]
    );
    return reply(answer, 'ai');
  } catch (err) {
    console.error('[ai_assistant] 大模型调用失败:', err && err.message);
    return reply(FALLBACK, 'kb');
  }
};
