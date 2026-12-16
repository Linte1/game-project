// pages/assistant/assistant.js
// 星心助手：小程序内功能引导对话
const app = getApp();

const QUICK = ['怎么报名活动', '签到码在哪里填', '证书怎么下载', '定位怎么用'];
const WELCOME = '你好，我是小Q，星心汇的公益小助手。\n报名、签到、证书、志愿时长、城市定位这些事都可以问我，也可以直接点下面的问题试试。';

Page({
  data: {
    messages: [{ id: 'm0', role: 'ai', text: WELCOME }],
    quick: QUICK,
    showQuick: true,
    input: '',
    sending: false,
    scrollInto: 'm0'
  },

  onInput(e) {
    this.setData({ input: e.detail.value || '' });
  },

  tapQuick(e) {
    const text = e.currentTarget.dataset.text;
    if (text) this.ask(text);
  },

  onSendTap() {
    const text = (this.data.input || '').trim();
    if (!text) return;
    this.ask(text);
  },

  async ask(rawText) {
    if (this.data.sending) return;
    const text = String(rawText || '').trim();
    if (!text) return;

    const messages = this.data.messages.concat([{
      id: `m${this.data.messages.length}`,
      role: 'me',
      text
    }]);
    this.setData({ messages, input: '', sending: true, showQuick: false }, () => this.scrollToBottom());

    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        throw new Error('云开发能力不可用');
      }

      const payload = messages
        .filter(item => item.id !== 'm0')
        .slice(-6)
        .map(item => ({
          role: item.role === 'me' ? 'user' : 'assistant',
          content: item.text
        }));

      const res = await wx.cloud.callFunction({
        name: 'ai_assistant',
        data: { messages: payload }
      });
      const result = res.result || {};
      if (result.code !== 200) {
        throw new Error(result.msg || '助手暂时不可用');
      }

      const answer = (result.data && result.data.answer) || '我没太理解，可以换个说法吗？';
      this.appendAi(answer);
    } catch (err) {
      console.error('[Assistant] 请求失败:', err);
      this.appendAi('助手连接失败了，请稍后再试。也可以先到「我的 → 我的报名与待办」自助查看。');
    } finally {
      this.setData({ sending: false }, () => this.scrollToBottom());
    }
  },

  appendAi(text) {
    const messages = this.data.messages.concat([{
      id: `m${this.data.messages.length}`,
      role: 'ai',
      text
    }]);
    this.setData({ messages }, () => this.scrollToBottom());
  },

  scrollToBottom() {
    const messages = this.data.messages || [];
    if (!messages.length) return;
    this.setData({ scrollInto: `m${messages.length - 1}` });
  }
});
