// components/ai-entry/index.js
// 可拖动的 AI 助手入口，点击进入星心助手对话页
const SIZE = 56;

Component({
  data: {
    x: 0,
    y: 0,
    ready: false
  },

  lifetimes: {
    attached() {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const width = info.windowWidth || 375;
      const height = info.windowHeight || 667;

      this.bounds = {
        minX: 8,
        maxX: Math.max(8, width - SIZE - 8),
        minY: 72,
        maxY: Math.max(72, height - SIZE - 40)
      };

      this.setData({
        x: this.bounds.maxX,
        y: this.bounds.maxY,
        ready: true
      });
    }
  },

  methods: {
    onTouchStart(e) {
      const touch = (e.touches && e.touches[0]) || {};
      this.drag = {
        startX: Number(touch.clientX) || 0,
        startY: Number(touch.clientY) || 0,
        originX: this.data.x,
        originY: this.data.y,
        moved: false
      };
    },

    onTouchMove(e) {
      if (!this.drag) return;
      const touch = (e.touches && e.touches[0]) || {};
      const dx = (Number(touch.clientX) || 0) - this.drag.startX;
      const dy = (Number(touch.clientY) || 0) - this.drag.startY;

      if (!this.drag.moved && Math.abs(dx) + Math.abs(dy) > 8) {
        this.drag.moved = true;
      }
      if (!this.drag.moved) return;

      const bounds = this.bounds;
      this.setData({
        x: Math.min(Math.max(this.drag.originX + dx, bounds.minX), bounds.maxX),
        y: Math.min(Math.max(this.drag.originY + dy, bounds.minY), bounds.maxY)
      });
    },

    onTouchEnd() {
      const moved = this.drag && this.drag.moved;
      this.drag = null;
      if (!moved) this.openAssistant();
    },

    openAssistant() {
      wx.navigateTo({ url: '/pages/assistant/assistant' });
    }
  }
});
