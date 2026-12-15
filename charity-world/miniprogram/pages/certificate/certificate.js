const app = getApp();

function calcHours(timeText) {
  const match = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(String(timeText || ''));
  if (!match) return 2;
  const minutes = (Number(match[3]) * 60 + Number(match[4])) - (Number(match[1]) * 60 + Number(match[2]));
  if (!Number.isFinite(minutes) || minutes <= 0) return 2;
  return Math.round((minutes / 60) * 10) / 10;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

Page({
  data: {
    loading: true,
    error: '',
    saving: false,
    cert: null
  },

  onLoad(options) {
    this.registrationId = options.registrationId ? decodeURIComponent(options.registrationId) : '';
    this.loadCertificate();
  },

  async loadCertificate() {
    if (!this.registrationId) {
      this.setData({ loading: false, error: '缺少报名记录' });
      return;
    }

    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        throw new Error('云开发能力不可用，请使用支持云开发的微信环境');
      }

      const res = await wx.cloud.callFunction({ name: 'my_registrations', data: {} });
      const result = res.result;
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '记录接口返回异常');
      }

      const payload = result.data || {};
      const registrations = Array.isArray(payload.registrations) ? payload.registrations : [];
      const record = registrations.find(item => item.id === this.registrationId);
      if (!record) throw new Error('未找到该报名记录');
      if (record.status !== 'checked_in') throw new Error('完成签到后才可领取证书');

      const userInfo = payload.userInfo || app.globalData.userInfo || {};
      const hours = calcHours(record.time);
      const dateCode = String(record.date || '').replace(/-/g, '') || '00000000';
      const cert = {
        name: userInfo.nickName || '志愿者',
        activityTitle: record.activityTitle || '公益活动',
        date: record.date || '',
        time: record.time || '',
        hours,
        // 优先使用签到核销时固化的编号，保证与云端核验结果一致
        code: record.certificateNo || `XXH-${dateCode}-${String(record.id).slice(-4).toUpperCase()}`
      };

      this.setData({ cert, loading: false, error: '' });
      wx.nextTick(() => this.drawCertificate(cert));
    } catch (err) {
      console.error('[Certificate] 加载失败:', err);
      this.setData({ loading: false, error: err.message || '证书加载失败' });
    }
  },

  drawCertificate(cert) {
    const query = wx.createSelectorQuery();
    query.select('#certCanvas').fields({ node: true, size: true }).exec(res => {
      const target = res && res[0];
      if (!target || !target.node) {
        console.error('[Certificate] 未获取到 canvas 节点');
        return;
      }
      const canvas = target.node;
      const ctx = canvas.getContext('2d');
      const W = 640;
      const H = 900;
      const scale = 2;
      canvas.width = W * scale;
      canvas.height = H * scale;
      ctx.scale(scale, scale);

      // 背景
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#0b1020');
      bg.addColorStop(0.55, '#111b31');
      bg.addColorStop(1, '#0a0e1a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 光晕
      const glow = ctx.createRadialGradient(W * 0.82, 90, 20, W * 0.82, 90, 320);
      glow.addColorStop(0, 'rgba(255, 209, 102, 0.22)');
      glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 金色外框
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.75)';
      ctx.lineWidth = 3;
      roundRect(ctx, 28, 28, W - 56, H - 56, 24);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 209, 102, 0.22)';
      ctx.lineWidth = 1;
      roundRect(ctx, 42, 42, W - 84, H - 84, 18);
      ctx.stroke();

      // 顶部标识
      ctx.fillStyle = 'rgba(255, 209, 102, 0.9)';
      ctx.beginPath();
      ctx.arc(W / 2, 108, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0a0e1a';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('星', W / 2, 109);

      // 标题
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText('志愿服务证书', W / 2, 186);

      ctx.fillStyle = 'rgba(255, 209, 102, 0.72)';
      ctx.font = '16px sans-serif';
      ctx.fillText('VOLUNTEER SERVICE CERTIFICATE', W / 2, 222);

      // 分隔线
      const line = ctx.createLinearGradient(120, 0, W - 120, 0);
      line.addColorStop(0, 'rgba(255, 209, 102, 0)');
      line.addColorStop(0.5, 'rgba(255, 209, 102, 0.75)');
      line.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = line;
      ctx.fillRect(120, 254, W - 240, 1.5);

      // 姓名
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.font = '20px sans-serif';
      ctx.fillText('兹证明', W / 2, 302);

      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(cert.name, W / 2, 360);

      // 正文
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.font = '22px sans-serif';
      ctx.fillText('参与「' + cert.activityTitle + '」', W / 2, 420);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.font = '20px sans-serif';
      ctx.fillText(`服务时间 ${cert.date} ${cert.time}`, W / 2, 458);

      // 时长展示
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      roundRect(ctx, W / 2 - 130, 496, 260, 96, 20);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.4)';
      ctx.lineWidth = 1;
      roundRect(ctx, W / 2 - 130, 496, 260, 96, 20);
      ctx.stroke();

      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 40px sans-serif';
      ctx.fillText(`${cert.hours} 小时`, W / 2, 536);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '17px sans-serif';
      ctx.fillText('累计志愿服务时长', W / 2, 572);

      // 寄语
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '19px sans-serif';
      ctx.fillText('感谢你用行动让世界多了一点温柔', W / 2, 650);

      // 底部信息
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.font = '16px sans-serif';
      ctx.fillText('证书编号', 76, 754);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = '18px sans-serif';
      ctx.fillText(cert.code, 76, 782);

      // 印章
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(239, 71, 111, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W - 130, 762, 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(239, 71, 111, 0.85)';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText('星心汇', W - 130, 754);
      ctx.font = '13px sans-serif';
      ctx.fillText('公益团队', W - 130, 780);

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.font = '15px sans-serif';
      ctx.fillText('星心汇 · Charity World', W - 76, 838);
    });
  },

  saveCertificate() {
    if (this.data.saving) return;
    this.setData({ saving: true });

    wx.createSelectorQuery()
      .select('#certCanvas')
      .fields({ node: true })
      .exec(res => {
        const target = res && res[0];
        if (!target || !target.node) {
          this.setData({ saving: false });
          wx.showToast({ title: '证书还未准备好', icon: 'none' });
          return;
        }

        wx.canvasToTempFilePath({
          canvas: target.node,
          success: fileRes => {
            wx.saveImageToPhotosAlbum({
              filePath: fileRes.tempFilePath,
              success: () => {
                this.setData({ saving: false });
                wx.showToast({ title: '已保存到相册', icon: 'success' });
              },
              fail: err => {
                this.setData({ saving: false });
                if (String(err.errMsg || '').indexOf('auth') >= 0) {
                  wx.showModal({
                    title: '需要相册权限',
                    content: '请在设置中允许保存图片到相册，然后重新保存。',
                    confirmText: '去设置',
                    success: modalRes => { if (modalRes.confirm) wx.openSetting({}); }
                  });
                } else {
                  wx.showToast({ title: '保存失败，请重试', icon: 'none' });
                }
              }
            });
          },
          fail: () => {
            this.setData({ saving: false });
            wx.showToast({ title: '生成图片失败', icon: 'none' });
          }
        });
      });
  },

  goTodo() {
    wx.switchTab({ url: '/pages/todo/todo' });
  },

  copyCode() {
    const cert = this.data.cert;
    if (!cert || !cert.code) return;
    wx.setClipboardData({
      data: cert.code,
      success: () => wx.showToast({ title: '编号已复制', icon: 'none' })
    });
  },

  goVerify() {
    const cert = this.data.cert;
    const code = cert && cert.code ? encodeURIComponent(cert.code) : '';
    wx.navigateTo({ url: `/pages/verify/verify?code=${code}` });
  }
});
