// pages/home/home.js
const app = getApp();

const WEEK_NAMES = ['日', '一', '二', '三', '四', '五', '六'];
const DAY_LIMIT = 4;
const HOT_LIMIT = 3;
const CITY_LIMIT = 3;
const CATEGORY_LIMIT = 8;
const ORGANIZER_LIMIT = 5;
const STATUS_TEXT = {
  registered: '待参加',
  checked_in: '已签到',
  cancelled: '已取消'
};

function pad(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatToday() {
  const now = new Date();
  const months = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  return `${months[now.getMonth()]}月${now.getDate()}日 · 星期${WEEK_NAMES[now.getDay()]}`;
}

function formatDayLabel(dateText) {
  const parts = String(dateText || '').split('-');
  if (parts.length < 3) return '';
  const date = new Date(`${parts[0]}/${parts[1]}/${parts[2]}`);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  return `${isToday ? '今天' : `周${WEEK_NAMES[date.getDay()]}`} · ${Number(parts[1])}月${Number(parts[2])}日`;
}

// 从今天起的 7 天
function buildWeekDays() {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today.getTime() + i * 86400000);
    days.push({
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      weekday: i === 0 ? '今天' : `周${WEEK_NAMES[d.getDay()]}`,
      day: d.getDate(),
      has: false
    });
  }
  return days;
}

// 距今天数：负数表示已过
function daysFromToday(dateText) {
  const date = new Date(String(dateText || '').replace(/-/g, '/'));
  if (Number.isNaN(date.getTime())) return NaN;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

// 同名计数器 -> 按数量倒序的数组
function countBy(list, pick) {
  const map = new Map();
  list.forEach(item => {
    const key = pick(item);
    if (!key) return;
    map.set(key, (map.get(key) || 0) + 1);
  });
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

// 去掉「市/省/区/县」后缀，便于把资料里的城市与活动城市对上
function normalizeCity(name) {
  return String(name || '').replace(/[市省区县]$/, '').trim();
}

Page({
  data: {
    todayText: formatToday(),
    weekDays: buildWeekDays(),
    selectedDate: buildWeekDays()[0].date,
    selectedLabel: formatDayLabel(buildWeekDays()[0].date),
    dayActivities: [],
    dayTotal: 0,
    dayMore: 0,
    mapCells: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    loading: true,
    bannerStats: {
      activityCount: 0,
      registrationCount: 0,
      remainingQuota: 0,
      cityCount: 0
    },
    urgent: null,
    categories: [],
    hotActivities: [],
    cityOptions: [],
    cityFilter: '',
    cityIsMine: false,
    cityActivities: [],
    cityTotal: 0,
    cityEmpty: false,
    otherActivities: [],
    organizers: [],
    myLogged: false,
    myRecent: []
  },

  onLoad() {
    this.loadActivities();
    this.loadMine();
  },

  onShow() {
    if (!this.data.loading) {
      this.loadActivities();
      this.loadMine();
    }
  },

  async loadActivities() {
    this.setData({ loading: true });
    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        throw new Error('云开发能力不可用');
      }

      const res = await wx.cloud.callFunction({ name: 'http_activities', data: {} });
      const result = res.result;
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '活动接口返回异常');
      }

      const payload = result.data || {};
      const list = Array.isArray(payload.activities) ? payload.activities : [];
      const activities = list.map(item => {
        const enrolled = Number(item.enrolled) || 0;
        const maxQuota = Number(item.maxQuota) || 0;
        return {
          id: item.id,
          title: item.title,
          category: item.category,
          organizer: item.organizer,
          date: item.date,
          time: item.time,
          location: item.location,
          province: item.province,
          city: item.city,
          enrolled,
          maxQuota,
          left: Math.max(
            0,
            Number.isFinite(Number(item.left)) ? Number(item.left) : maxQuota - enrolled
          )
        };
      });
      this.activities = activities;

      const stats = payload.stats || {};
      const weekDays = buildWeekDays().map(day => ({
        ...day,
        has: activities.some(item => item.date === day.date)
      }));

      // 城市聚合：按市优先，没有市则用省；资料里的城市即使没有活动也放在首位
      const allCities = countBy(activities, item => item.city || item.province);
      const local = this.ensureMyCity(allCities.slice(0, 5));
      const cityOptions = local.cities;

      this.setData({
        weekDays,
        bannerStats: {
          activityCount: Number(stats.activityCount) || 0,
          registrationCount: Number(stats.registrationCount) || 0,
          remainingQuota: Number(stats.remainingQuota) || 0,
          cityCount: allCities.length
        },
        urgent: this.buildUrgent(activities),
        categories: countBy(activities, item => item.category).slice(0, CATEGORY_LIMIT),
        hotActivities: activities
          .slice()
          .sort((a, b) => b.enrolled - a.enrolled)
          .slice(0, HOT_LIMIT)
          .map((item, index) => ({ ...item, rank: pad(index + 1) })),
        cityOptions,
        organizers: countBy(activities, item => item.organizer)
          .slice(0, ORGANIZER_LIMIT)
          .map(item => ({ ...item, initial: item.name.slice(0, 1) }))
      });

      this.applyDay(this.data.selectedDate);
      this.applyCity(this.data.cityFilter || local.myCity || (cityOptions[0] && cityOptions[0].name) || '');
    } catch (err) {
      console.error('[Home] 加载活动失败:', err);
      this.activities = [];
      this.setData({
        weekDays: buildWeekDays(),
        dayActivities: [],
        dayTotal: 0,
        dayMore: 0,
        urgent: null,
        categories: [],
        hotActivities: [],
        cityOptions: [],
        cityFilter: '',
        cityActivities: [],
        cityTotal: 0,
        cityEmpty: false,
        otherActivities: [],
        organizers: [],
        bannerStats: {
          activityCount: 0,
          registrationCount: 0,
          remainingQuota: 0,
          cityCount: 0
        }
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 紧急提醒：名额紧张或 3 天内开始，取最紧急的一条
  buildUrgent(activities) {
    const candidates = activities
      .filter(item => {
        if (item.left <= 0) return false;
        const days = daysFromToday(item.date);
        return item.left <= 3 || (days >= 0 && days <= 3);
      })
      .map(item => ({ item, days: daysFromToday(item.date) }))
      .sort((a, b) => {
        const da = Number.isNaN(a.days) ? 99 : a.days;
        const db = Number.isNaN(b.days) ? 99 : b.days;
        return (da - db) || (a.item.left - b.item.left);
      });

    if (!candidates.length) return null;

    const { item, days } = candidates[0];
    const dayText = Number.isNaN(days)
      ? item.date
      : (days === 0 ? '今天开始' : (days === 1 ? '明天开始' : `${days} 天后开始`));
    return {
      id: item.id,
      title: item.title,
      left: item.left,
      label: `${dayText} · 仅剩 ${item.left} 个名额`
    };
  },

  // 我的动态：登录态静默加载，失败不影响首页
  async loadMine() {
    if (!app.globalData.cloudAvailable || !wx.cloud) return;
    try {
      const res = await wx.cloud.callFunction({ name: 'my_registrations', data: {} });
      const result = res.result;
      if (!result || result.code !== 200) return;

      const payload = result.data || {};
      if (!payload.userInfo) {
        this.setData({ myLogged: false, myRecent: [] });
        return;
      }
      // 资料里的城市用于「按城市逛」优先展示
      app.globalData.userInfo = payload.userInfo;

      const registrations = Array.isArray(payload.registrations) ? payload.registrations : [];
      const myRecent = registrations
        .slice()
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, 2)
        .map(item => ({
          id: item.id,
          title: item.activityTitle,
          date: item.date || '时间待定',
          statusText: STATUS_TEXT[item.status] || '已报名',
          statusClass: item.status === 'checked_in'
            ? 'ok'
            : (item.status === 'cancelled' ? 'off' : 'wait')
        }));
      this.setData({ myLogged: true, myRecent });
      this.applyCityPreference();
    } catch (err) {
      console.error('[Home] 加载我的动态失败:', err);
    }
  },

  tapDay(e) {
    this.applyDay(e.currentTarget.dataset.date);
  },

  applyDay(date) {
    const activities = this.activities || [];
    const matched = activities.filter(item => item.date === date);
    this.setData({
      selectedDate: date,
      selectedLabel: formatDayLabel(date),
      dayActivities: matched.slice(0, DAY_LIMIT),
      dayTotal: matched.length,
      dayMore: Math.max(0, matched.length - DAY_LIMIT)
    });
  },

  tapCity(e) {
    this.applyCity(e.currentTarget.dataset.name);
  },

  // 用户资料里的城市
  myCityName() {
    const userCity = (app.globalData.userInfo && app.globalData.userInfo.city) || '';
    return String(userCity).trim();
  },

  // 把自己的城市插到城市列表首位；本地没有活动时也会留一个「本地」入口
  ensureMyCity(cities) {
    const myCity = this.myCityName();
    if (!myCity) return { cities, myCity: '' };

    const target = normalizeCity(myCity);
    const hit = cities.find(item => normalizeCity(item.name) === target);
    if (hit) {
      return {
        cities: [hit, ...cities.filter(item => item !== hit)],
        myCity: hit.name
      };
    }
    return {
      cities: [{ name: myCity, count: 0, local: true }, ...cities],
      myCity
    };
  },

  // 拿到用户资料后，把自己的城市排到第一位并默认选中
  applyCityPreference() {
    const cities = this.data.cityOptions || [];
    if (!cities.length) return;
    const local = this.ensureMyCity(cities);
    if (!local.myCity) return;
    this.setData({ cityOptions: local.cities });
    this.applyCity(local.myCity);
  },

  applyCity(name) {
    if (!name) {
      this.setData({
        cityActivities: [],
        cityTotal: 0,
        cityFilter: '',
        cityIsMine: false,
        cityEmpty: false,
        otherActivities: []
      });
      return;
    }

    const target = normalizeCity(name);
    const myCity = this.myCityName();
    const isMine = Boolean(myCity) && normalizeCity(myCity) === target;
    const matched = (this.activities || [])
      .filter(item => normalizeCity(item.city || item.province) === target);

    this.setData({
      cityFilter: name,
      cityIsMine: isMine,
      cityActivities: matched.slice(0, CITY_LIMIT),
      cityTotal: matched.length,
      cityEmpty: isMine && matched.length === 0,
      otherActivities: isMine && matched.length === 0 ? this.buildOtherActivities(target) : []
    });
  },

  // 本地没有活动时，补充展示其他地区的活动
  buildOtherActivities(target) {
    return (this.activities || [])
      .filter(item => normalizeCity(item.city || item.province) !== target)
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(0, CITY_LIMIT)
      .map(item => ({
        id: item.id,
        title: item.title,
        date: item.date,
        city: item.city || item.province,
        location: item.location,
        left: item.left
      }));
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  // 分类入口：把分类带到公益活动页并应用筛选
  goCategory(e) {
    const name = e.currentTarget.dataset.name;
    if (!name) return;
    app.globalData.pendingCategory = name;
    wx.switchTab({ url: '/pages/index/index' });
  },

  goActivities() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  goTodo() {
    wx.switchTab({ url: '/pages/todo/todo' });
  },

  // 官网无备案，只能复制链接在浏览器打开
  goWebsite() {
    wx.setClipboardData({
      data: 'https://linte1.github.io/game-project/charity-world/website/',
      success: () => wx.showToast({ title: '官网链接已复制', icon: 'none' })
    });
  },

  async onPullDownRefresh() {
    try {
      await this.loadActivities();
      await this.loadMine();
    } finally {
      wx.stopPullDownRefresh();
    }
  }
});
