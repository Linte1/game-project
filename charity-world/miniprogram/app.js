// 星火公益小程序 全局入口
// 兼容测试号（无云开发）和正式号（有云开发）两种环境

App({
  onLaunch() {
    // 云开发能力检测（测试号没有，会自动跳过）
    this.cloudAvailable = !!wx.cloud;

    if (this.cloudAvailable) {
      wx.cloud.init({
        env: cloud.DYNAMIC_CURRENT_ENV, // 正式号会自动读取当前环境
        traceUser: true,
      });

      // 正式号：调用 login 云函数获取 openid
      wx.cloud.callFunction({
        name: 'login',
        success: res => {
          this.globalData.openid = res.result.openid;
          console.log('[App] 云开发 openid:', res.result.openid);
        },
        fail: err => {
          console.warn('[App] 云登录失败（可能还没部署云函数）:', err.errMsg || err);
          this.globalData.openid = 'dev_mode_' + Math.random().toString(36).slice(2, 10);
        }
      });
    } else {
      // 测试号：用本地模拟 openid
      console.log('[App] 测试号模式，跳过云开发');
      this.globalData.openid = 'dev_mode_' + Math.random().toString(36).slice(2, 10);
    }
  },

  globalData: {
    openid: null,
    userInfo: null,
    cloudAvailable: false,
    // Mock 活动数据 —— 测试号用这个；正式号上线后会被云函数替换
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
