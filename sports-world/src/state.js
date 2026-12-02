// 游戏状态、存档、技能成长与主线任务系统

export const SAVE_KEY = 'sportsWorld_save_v1';
export const SAVE_VERSION = 2;

export const SPORTS = {
  basketball: {
    id: 'basketball',
    name: '篮球',
    icon: '🏀',
    color: '#ff8a2b',
    desc: '在球场上自由运球、跑动，随时出手投篮。',
    tip: 'WASD 移动，鼠标控制视角，按住左键蓄力投篮。'
  },
  football: {
    id: 'football',
    name: '足球',
    icon: '⚽',
    color: '#34d399',
    desc: '带球跑动，瞄准球门，用力量与角度破门。',
    tip: 'WASD 带球移动，鼠标瞄准，按住左键蓄力射门。'
  },
  badminton: {
    id: 'badminton',
    name: '羽毛球',
    icon: '🏸',
    color: '#35d6e8',
    desc: '与对手隔网对打，移动到位挥拍，先得 11 分获胜。',
    tip: 'WASD 移动，球靠近时按左键挥拍，发球也按左键。'
  }
};

export const SPORT_IDS = ['basketball', 'football', 'badminton'];

const TITLES = [
  '菜鸟', '运动新人', '业余爱好者', '体育特长生', '校队主力',
  '职业新秀', '全明星', '体坛健将', '传奇运动员', '体育大神'
];

// 成就系统：达成后解锁皮肤
export const ACHIEVEMENTS = [
  { id: 'first_score', title: '首开纪录', desc: '任意项目首次得分', icon: '🎯', skin: 'blue', check: (s) => s.stats.totalScores >= 1 },
  { id: 'streak_5', title: '手感火热', desc: '篮球连续命中 5 球', icon: '🔥', skin: 'red', check: (s) => s.stats.bestStreak >= 5 },
  { id: 'dunk_3', title: '扣篮大师', desc: '单场扣篮 3 次', icon: '💪', skin: 'purple', check: (s) => s.stats.dunks >= 3 },
  { id: 'football_5', title: '百步穿杨', desc: '足球单场进 5 球', icon: '⚽', skin: 'green', check: (s) => s.stats.bestFootball >= 5 },
  { id: 'badminton_win', title: '羽球高手', desc: '羽毛球赢下一局', icon: '🏸', skin: 'cyan', check: (s) => s.skills.badminton.wins >= 1 },
  { id: 'all_5', title: '全能运动员', desc: '三个项目各训练 5 次', icon: '🏆', skin: 'black', check: (s) => SPORT_IDS.every((id) => s.skills[id].plays >= 5) }
];

// 皮肤定义：成就解锁
export const SKINS = {
  default: { name: '经典橙', jersey: 0xff8a2b, shorts: 0x1e2b45, number: '7', locked: false },
  blue: { name: '海洋蓝', jersey: 0x2f6fbd, shorts: 0xffffff, number: '23', locked: true, achieve: 'first_score' },
  red: { name: '火焰红', jersey: 0xd9534f, shorts: 0x1a1a2e, number: '10', locked: true, achieve: 'streak_5' },
  purple: { name: '王者紫', jersey: 0x8a6bd1, shorts: 0x1a1a2e, number: '8', locked: true, achieve: 'dunk_3' },
  green: { name: '草地绿', jersey: 0x2ec27e, shorts: 0xffffff, number: '9', locked: true, achieve: 'football_5' },
  cyan: { name: '天空青', jersey: 0x35d6e8, shorts: 0x1b2a45, number: '11', locked: true, achieve: 'badminton_win' },
  black: { name: '暗夜黑', jersey: 0x1a1a2e, shorts: 0x333333, number: '99', locked: true, achieve: 'all_5' }
};

// 主线任务链（可做可不做）
export const QUESTS = [
  {
    id: 'q_start',
    title: '新手启程',
    desc: '完成任意一次体育项目训练',
    reward: { growth: 60, exp: 20 },
    check: (s) => s.stats.trainings >= 1
  },
  {
    id: 'q_focus',
    title: '专注修炼',
    desc: '把主修项目的熟练度提升到 Lv.2',
    reward: { growth: 100, exp: 25 },
    check: (s) => !!s.mainSport && s.skills[s.mainSport].level >= 2
  },
  {
    id: 'q_all',
    title: '全面发展',
    desc: '篮球、足球、羽毛球各训练至少一次',
    reward: { growth: 140, exp: 0 },
    check: (s) => SPORT_IDS.every((id) => s.skills[id].plays >= 1)
  },
  {
    id: 'q_challenge',
    title: '挑战自我',
    desc: '单场篮球得到 12 分，或足球射进 3 球，或羽毛球赢下一局',
    reward: { growth: 180, exp: 30 },
    check: (s) => s.stats.bestBasketball >= 12
      || s.stats.bestFootball >= 3
      || s.skills.badminton.wins >= 1
  },
  {
    id: 'q_master',
    title: '大神的道路',
    desc: '把主修项目的熟练度提升到 Lv.5',
    reward: { growth: 320, exp: 0 },
    check: (s) => !!s.mainSport && s.skills[s.mainSport].level >= 5
  }
];

export function expNeed(level) {
  return Math.round(80 + (level - 1) * 60);
}

export function growthNeed(level) {
  return 100 + (level - 1) * 85;
}

function defaultSkills() {
  return {
    basketball: { level: 1, exp: 0, plays: 0, totalScore: 0 },
    football: { level: 1, exp: 0, plays: 0, totalGoals: 0 },
    badminton: { level: 1, exp: 0, plays: 0, wins: 0 }
  };
}

function defaultState() {
  return {
    version: SAVE_VERSION,
    mainSport: null,
    stamina: 100,
    growth: 0,
    skills: defaultSkills(),
    stats: {
      trainings: 0,
      bestBasketball: 0,
      bestFootball: 0,
      questsDone: 0,
      totalScores: 0,
      bestStreak: 0,
      dunks: 0
    },
    // 本地排行榜：每个项目保留前 5 条最佳成绩
    records: { basketball: [], football: [], badminton: [] },
    quest: { index: 0, done: [] },
    achievements: [],
    skin: 'default'
  };
}

export const state = defaultState();

/* ---------------- 存档 ---------------- */

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || data.version !== SAVE_VERSION) {
      localStorage.removeItem(SAVE_KEY);
      return false;
    }
    const fresh = defaultState();
    Object.assign(state, fresh, data);
    state.skills = { ...fresh.skills, ...(data.skills || {}) };
    state.stats = { ...fresh.stats, ...(data.stats || {}) };
    state.records = { ...fresh.records, ...(data.records || {}) };
    state.quest = { ...fresh.quest, ...(data.quest || {}) };
    if (!state.mainSport || !SPORTS[state.mainSport]) state.mainSport = null;
    return true;
  } catch (e) {
    console.warn('[sports] 存档读取失败，已忽略', e);
    return false;
  }
}

export function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('[sports] 存档写入失败', e);
  }
}

export function resetState() {
  Object.assign(state, defaultState());
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
}

export function hasProgress() {
  return !!state.mainSport;
}

/* ---------------- 查询 ---------------- */

export function maxStamina() {
  return 100 + (growthInfo().level - 1) * 6;
}

export function skillProgress(id) {
  const sk = state.skills[id];
  const need = expNeed(sk.level);
  return { level: sk.level, exp: sk.exp, need, ratio: Math.min(1, sk.exp / need) };
}

export function growthInfo() {
  let level = 1;
  let remaining = Math.max(0, state.growth);
  let need = growthNeed(level);
  while (remaining >= need && level < 10) {
    remaining -= need;
    level += 1;
    need = growthNeed(level);
  }
  return {
    level,
    title: TITLES[level - 1],
    cur: Math.floor(level >= 10 ? need : remaining),
    need,
    ratio: level >= 10 ? 1 : Math.min(1, remaining / need)
  };
}

/* ---------------- 成长 ---------------- */

export function addGrowth(amount) {
  if (!amount) return;
  const before = growthInfo().level;
  state.growth += amount;
  const after = growthInfo().level;
  if (after > before) {
    state.stamina = maxStamina();
  }
  return { levelUp: after > before, from: before, to: after };
}

/**
 * 增加技能熟练度
 * @param {string} id 项目
 * @param {number} amount 基础经验
 * @param {boolean} raw 为 true 时不计算主修加成
 */
export function addSkillExp(id, amount, raw = false) {
  if (!id || !state.skills[id] || amount <= 0) {
    return { gained: 0, levelUp: false, from: 1, to: 1 };
  }
  const isMain = state.mainSport === id;
  const gained = Math.round(amount * (raw ? 1 : (isMain ? 1.25 : 1)));
  const sk = state.skills[id];
  const fromLevel = sk.level;
  sk.exp += gained;
  let levelUp = false;
  while (sk.level < 10 && sk.exp >= expNeed(sk.level)) {
    sk.exp -= expNeed(sk.level);
    sk.level += 1;
    levelUp = true;
  }
  if (sk.level >= 10) sk.exp = Math.min(sk.exp, expNeed(10));
  addGrowth(gained);
  saveState();
  return { gained, levelUp, from: fromLevel, to: sk.level, isMain };
}

/* ---------------- 体力 ---------------- */

export function spendStamina(amount) {
  if (state.stamina <= 0) return false;
  state.stamina = Math.max(0, state.stamina - amount);
  return true;
}

export function regenStamina(dt, rate = 8) {
  const max = maxStamina();
  if (state.stamina < max) {
    state.stamina = Math.min(max, state.stamina + rate * dt);
  }
}

/* ---------------- 训练记录 ---------------- */

/** 写入本地排行榜（每项保留前 5） */
export function addRecord(id, value) {
  if (!id || !state.records || !state.records[id] || !(value > 0)) return;
  const list = state.records[id];
  list.push({ v: Math.round(value), d: Date.now() });
  list.sort((a, b) => b.v - a.v);
  if (list.length > 5) list.length = 5;
  saveState();
}

export function recordTraining(id, data = {}) {
  state.stats.trainings += 1;
  const sk = state.skills[id];
  if (!sk) return;
  sk.plays += 1;
  if (id === 'basketball') {
    sk.totalScore += data.score || 0;
    state.stats.bestBasketball = Math.max(state.stats.bestBasketball, data.score || 0);
    addRecord(id, data.score || 0);
  } else if (id === 'football') {
    sk.totalGoals += data.goals || 0;
    state.stats.bestFootball = Math.max(state.stats.bestFootball, data.goals || 0);
    addRecord(id, data.goals || 0);
  } else if (id === 'badminton') {
    if (data.won) sk.wins += 1;
    addRecord(id, data.score || 0);
  }
  saveState();
}

/* ---------------- 任务 ---------------- */

export function activeQuest() {
  return QUESTS[state.quest.index] || null;
}

/** 检查并结算可完成的任务，返回本次完成的任务数组 */
export function checkQuests() {
  const completed = [];
  let guard = 0;
  while (state.quest.index < QUESTS.length && guard < 10) {
    guard += 1;
    const q = QUESTS[state.quest.index];
    if (!q.check(state)) break;
    state.quest.done.push(q.id);
    state.quest.index += 1;
    state.stats.questsDone += 1;
    addGrowth(q.reward.growth || 0);
    if (q.reward.exp && state.mainSport) {
      addSkillExp(state.mainSport, q.reward.exp, true);
    }
    completed.push(q);
  }
  if (completed.length) saveState();
  return completed;
}

export function questStatus(index) {
  if (index < state.quest.index) return 'done';
  if (index === state.quest.index) return 'active';
  return 'locked';
}

/* ---------------- 成就与皮肤 ---------------- */

/** 检查并解锁新成就，返回本次解锁的成就数组 */
export function checkAchievements() {
  const unlocked = [];
  ACHIEVEMENTS.forEach((a) => {
    if (state.achievements.includes(a.id)) return;
    if (a.check(state)) {
      state.achievements.push(a.id);
      unlocked.push(a);
      // 解锁对应皮肤
      if (a.skin && SKINS[a.skin]) SKINS[a.skin].locked = false;
    }
  });
  if (unlocked.length) saveState();
  return unlocked;
}

/** 获取当前皮肤配置 */
export function currentSkin() {
  return SKINS[state.skin] || SKINS.default;
}

/** 切换皮肤（仅已解锁的） */
export function setSkin(id) {
  if (!SKINS[id] || SKINS[id].locked) return false;
  state.skin = id;
  saveState();
  return true;
}

/** 获取所有皮肤列表（含锁定状态） */
export function skinList() {
  return Object.entries(SKINS).map(([id, s]) => ({ id, ...s }));
}
