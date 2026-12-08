// 星火公益小程序 全局入口
App({
  onLaunch() {
    // 初始化云开发（上线时替换为真实 envId）
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
    } else {
      wx.cloud.init({
        // env: 'charity-xxxx', // TODO: 替换为你的云开发环境 ID
        traceUser: true,
      });
    }

    // 登录获取 openid
    this.login();
  },

  login() {
    wx.cloud.callFunction({
      name: 'login',
      data: {},
      success: res => {
        this.globalData.openid = res.result.openid;
        console.log('[App] openid:', res.result.openid);
      },
      fail: err => {
        console.error('[App] 登录失败:', err);
      }
    });
  },

  globalData: {
    openid: null,
    userInfo: null,
    // Mock 活动数据 —— 上线后注释掉，改用云函数获取
    mockActivities: [
      {
        id: 'act_001',
        title: '城市公园垃圾清理',
        category: '环境保护',
        location: '北京市朝阳区奥森公园',
        date: '2026-12-14', time: '09:00 - 12:00',
        enrolled: 28, maxQuota: 40,
        organizer: '绿色北京志愿者联盟',
        desc: '在奥林匹克森林公园开展徒步垃圾清理活动，保护城市绿肺。欢迎携带防晒帽、水杯、运动鞋。'
      },
      {
        id: 'act_002',
        title: '独居老人冬日陪伴',
        category: '关爱老人',
        location: '上海市浦东新区陆家嘴社区',
        date: '2026-12-13', time: '14:00 - 17:00',
        enrolled: 12, maxQuota: 15,
        urgent: true,
        organizer: '陆家嘴爱心汇',
        desc: '为社区独居老人提供陪伴聊天、代购代办、简单家务等服务。'
      },
      {
        id: 'act_003',
        title: '山区小学图书捐赠',
        category: '教育助学',
        location: '云南省临沧市云县',
        date: '2026-12-20', time: '全天',
        enrolled: 8, maxQuota: 20,
        status: 'cool',
        organizer: '云朵读书计划',
        desc: '为山区小学建立班级图书角，开展共读活动。可携带家中闲置少儿书籍。'
      },
      {
        id: 'act_004',
        title: '流浪动物救助行动',
        category: '动物保护',
        location: '广州市天河区救助基地',
        date: '2026-12-15', time: '10:00 - 16:00',
        enrolled: 5, maxQuota: 12,
        organizer: '广州流浪动物之家',
        desc: '为救助基地清理卫生、喂食遛狗、协助领养咨询。需年满16岁。'
      },
      {
        id: 'act_005',
        title: '红色景区公益讲解',
        category: '文化传承',
        location: '江西省吉安市井冈山市',
        date: '2026-12-22', time: '08:00 - 17:00',
        enrolled: 15, maxQuota: 20,
        organizer: '井冈山志愿讲解团',
        desc: '为游客提供免费红色历史讲解，传承革命精神。需要岗前培训1小时。'
      },
      {
        id: 'act_006',
        title: '自闭症儿童手工陪伴',
        category: '特殊关爱',
        location: '成都市锦江区公益中心',
        date: '2026-12-16', time: '09:30 - 15:30',
        enrolled: 3, maxQuota: 8,
        urgent: true,
        organizer: '星愿儿童关爱中心',
        desc: '陪同自闭症儿童进行手工创作、音乐治疗等康复活动。需要耐心和爱心。'
      }
    ]
  }
});
