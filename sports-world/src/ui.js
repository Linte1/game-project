// 界面控制：HUD、通知、项目选择、技能/任务面板、训练结算、小地图

import {
  state, SPORTS, SPORT_IDS, QUESTS, growthInfo, skillProgress,
  activeQuest, questStatus, expNeed
} from './state.js?v=11';
import { LAYOUT } from './world.js?v=11';
import { sfx } from './audio.js?v=11';
import { ICONS, iconFor } from './icons.js?v=11';

/** 各项目常驻玩法教程：桌面与触屏两套按键叫法 */
const SPORT_GUIDES = {
  basketball: {
    desktop: [
      ['WASD', '移动 · Shift 冲刺'],
      ['左键', '按住蓄力，绿区松开完美出手'],
      ['Shift', '篮下上篮 / 扣篮'],
      ['R', '把球召回手上']
    ],
    mobile: [
      ['摇杆', '按住屏幕左侧移动'],
      ['动作', '按住蓄力，绿区松开'],
      ['冲刺', '篮下上篮 / 扣篮'],
      ['要球', '把球召回手上']
    ]
  },
  football: {
    desktop: [
      ['WASD', '移动 · Shift 冲刺'],
      ['左键', '按住蓄力射门，左右摆鼠标踢弧线'],
      ['R', '把球召回脚下']
    ],
    mobile: [
      ['摇杆', '按住屏幕左侧移动'],
      ['动作', '按住蓄力，左右滑动踢弧线'],
      ['要球', '把球召回脚下']
    ]
  },
  badminton: {
    desktop: [
      ['WASD', '移动 · Shift 冲刺'],
      ['左键', '发球 / 挥拍'],
      ['Shift', '扣杀 · 打两边线'],
      ['F', '挑高球 · 压后场']
    ],
    mobile: [
      ['摇杆', '按住屏幕左侧移动'],
      ['动作', '发球 / 挥拍'],
      ['冲刺', '高球时扣杀'],
      ['挑高', '高远球压后场']
    ]
  }
};

/** AI 对抗难度：随该项目熟练度从简单到困难 */
export function aiDiffLabel(id) {
  const lv = (state.skills[id] && state.skills[id].level) || 1;
  if (lv <= 2) return '简单';
  if (lv <= 4) return '普通';
  return '困难';
}

export class UI {
  constructor() {
    this.selectedSport = null;
    this.handlers = {};
    this.lastPrompt = null;
    this.lastToastMsg = '';
    this.lastToastAt = -9999;
    this.cache();
    this.applyIcons();
  }

  /** 把 HTML 里 data-icon 的占位元素替换成统一线性图标 */
  applyIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      const svg = ICONS[el.dataset.icon];
      if (svg) el.innerHTML = svg;
    });
  }

  cache() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      sportHud: $('sport-hud'),
      startScreen: $('start-screen'),
      selectScreen: $('select-screen'),
      modeScreen: $('mode-screen'),
      resultScreen: $('result-screen'),
      panelSkills: $('panel-skills'),
      panelQuests: $('panel-quests'),
      pauseScreen: $('pause-screen'),
      toasts: $('toasts'),

      txtTitle: $('txt-title'),
      txtGrowthLv: $('txt-growth-lv'),
      barGrowth: $('bar-growth'),
      txtGrowthNum: $('txt-growth-num'),
      hudMainSport: $('hud-main-sport'),
      barStamina: $('bar-stamina'),
      txtStamina: $('txt-stamina'),
      txtSkillLabel: $('txt-skill-label'),
      barSkill: $('bar-skill'),
      txtSkill: $('txt-skill'),

      qtName: $('qt-name'),
      qtDesc: $('qt-desc'),
      qtReward: $('qt-reward'),
      minimap: $('minimap'),
      prompt: $('interact-prompt'),
      promptText: $('interact-text'),

      btnStart: $('btn-start'),
      btnSelectConfirm: $('btn-select-confirm'),
      sportCards: document.querySelectorAll('.sport-card'),
      modeTitle: $('mode-title'),
      modeAiDesc: $('mode-ai-desc'),
      modeAiDiff: $('mode-ai-diff'),
      modeOptions: document.querySelectorAll('.mode-option'),
      btnModeBack: $('btn-mode-back'),

      rsIcon: $('rs-icon'),
      rsTitle: $('rs-title'),
      rsGrade: $('rs-grade'),
      rsStats: $('rs-stats'),
      rsExp: $('rs-exp'),
      rsLevelupRow: $('rs-levelup-row'),
      rsLevelup: $('rs-levelup'),
      rsGrowth: $('rs-growth'),
      btnResultBack: $('btn-result-back'),
      btnResultRetry: $('btn-result-retry'),

      skillsBody: $('skills-body'),
      questsBody: $('quests-body'),

      pauseScreen: $('pause-screen'),
      btnResume: $('btn-resume'),
      btnReset: $('btn-reset'),

      spIcon: $('sp-icon'),
      spName: $('sp-name'),
      spSub: $('sp-sub'),
      spScore: $('sp-score'),
      sportTip: $('sport-tip'),
      sportGuide: $('sport-guide'),
      powerWrap: $('power-wrap'),
      pwFill: $('pw-fill'),
      pwMarker: $('pw-marker'),
      pwPerfect: $('pw-perfect'),
      pwValue: $('pw-value'),
      sprintHud: $('sprint-hud'),
      keyA: $('key-a'),
      keyD: $('key-d'),
      cadenceFill: $('cadence-fill'),
      sprintDist: $('sprint-dist'),
      countdown: $('countdown'),
      aimReticle: $('aim-reticle')
    };
  }

  bind(handlers) {
    this.handlers = handlers;
    this.el.btnStart.addEventListener('click', () => { sfx.click(); handlers.onStart && handlers.onStart(); });

    this.el.sportCards.forEach((card) => {
      card.addEventListener('click', () => this.selectSport(card.dataset.sport));
      card.addEventListener('mouseenter', () => sfx.hover());
    });

    this.el.btnSelectConfirm.addEventListener('click', () => {
      if (!this.selectedSport) return;
      sfx.click();
      handlers.onSelect && handlers.onSelect(this.selectedSport);
    });

    this.el.modeOptions.forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        handlers.onModeSelect && handlers.onModeSelect(btn.dataset.mode);
      });
    });

    if (this.el.btnModeBack) {
      this.el.btnModeBack.addEventListener('click', () => {
        sfx.click();
        handlers.onModeBack && handlers.onModeBack();
      });
    }

    this.el.btnResultBack.addEventListener('click', () => {
      sfx.click();
      handlers.onResultBack && handlers.onResultBack();
    });

    if (this.el.btnResultRetry) {
      this.el.btnResultRetry.addEventListener('click', () => {
        sfx.click();
        handlers.onResultRetry && handlers.onResultRetry();
      });
    }

    this.el.btnResume.addEventListener('click', () => {
      sfx.click();
      handlers.onResume && handlers.onResume();
    });

    this.el.btnReset.addEventListener('click', () => {
      sfx.click();
      handlers.onReset && handlers.onReset();
    });

    document.querySelectorAll('.panel-close').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        handlers.onClosePanel && handlers.onClosePanel(btn.dataset.close);
      });
    });
  }

  selectSport(id) {
    this.selectedSport = id;
    this.el.sportCards.forEach((card) => {
      card.classList.toggle('selected', card.dataset.sport === id);
    });
    this.el.btnSelectConfirm.disabled = false;
    sfx.click();
  }

  /* ===================== 界面切换 ===================== */

  showStart(show, hasSave = false) {
    this.el.startScreen.classList.toggle('hidden', !show);
    this.el.btnStart.textContent = hasSave ? '继续运动生涯' : '进入体育公园';
  }

  showSelect(show) {
    this.el.selectScreen.classList.toggle('hidden', !show);
    if (show) {
      this.selectedSport = null;
      this.el.btnSelectConfirm.disabled = true;
      this.el.sportCards.forEach((c) => c.classList.remove('selected'));
    }
  }

  showHud(show) {
    this.el.hud.classList.toggle('hidden', !show);
  }

  /** 训练模式选择：自由训练 / AI 对抗，并显示当前熟练度对应的 AI 难度 */
  showMode(id) {
    const sp = SPORTS[id];
    if (!sp) return;
    this.el.modeTitle.textContent = `${sp.name}训练`;
    const label = aiDiffLabel(id);
    this.el.modeAiDesc.textContent = `AI 会贴身防守并抢断 · 当前难度：${label}`;
    this.el.modeAiDiff.textContent = `难度 · ${label}`;
    this.el.modeScreen.classList.remove('hidden');
  }

  hideMode() {
    this.el.modeScreen.classList.add('hidden');
  }

  modeOpen() {
    return !this.el.modeScreen.classList.contains('hidden');
  }

  showSportHud(show) {
    this.el.sportHud.classList.toggle('hidden', !show);
    this.el.hud.classList.toggle('hidden', show);
  }

  hideSportUI() {
    this.el.sportHud.classList.add('hidden');
    this.el.powerWrap.classList.add('hidden');
    this.el.countdown.classList.add('hidden');
    this.el.aimReticle.classList.add('hidden');
  }

  showPause(show) {
    this.el.pauseScreen.classList.toggle('hidden', !show);
  }

  showResult(data) {
    this.el.resultScreen.classList.remove('hidden');
    this.el.rsIcon.innerHTML = iconFor(data.icon);
    this.el.rsTitle.textContent = data.title || '训练结束';
    this.el.rsGrade.textContent = data.grade || 'C';
    this.el.rsStats.innerHTML = (data.stats || []).map((s) => (
      `<div class="rs-stat"><b>${s.value}</b><span>${s.label}</span></div>`
    )).join('');
    this.el.rsExp.textContent = `+${data.expGained || 0}`;
    this.el.rsGrowth.textContent = `+${data.growthGained || 0}`;
    if (data.levelUp && data.levelUp.levelUp) {
      this.el.rsLevelupRow.style.display = 'flex';
      this.el.rsLevelup.textContent = `Lv.${data.levelUp.from} → Lv.${data.levelUp.to}`;
    } else {
      this.el.rsLevelupRow.style.display = 'none';
    }
  }

  hideResult() {
    this.el.resultScreen.classList.add('hidden');
  }

  /* ===================== 面板 ===================== */

  showPanel(name) {
    this.renderSkills();
    this.renderQuests();
    this.el.panelSkills.classList.toggle('hidden', name !== 'skills');
    this.el.panelQuests.classList.toggle('hidden', name !== 'quests');
  }

  hidePanels() {
    this.el.panelSkills.classList.add('hidden');
    this.el.panelQuests.classList.add('hidden');
  }

  panelOpen() {
    return !this.el.panelSkills.classList.contains('hidden')
      || !this.el.panelQuests.classList.contains('hidden');
  }

  renderSkills() {
    this.el.skillsBody.innerHTML = SPORT_IDS.map((id) => {
      const sp = SPORTS[id];
      const pr = skillProgress(id);
      const isMain = state.mainSport === id;
      const best = id === 'badminton'
        ? (state.skills.badminton.wins ? `胜场 ${state.skills.badminton.wins}` : '暂无胜场')
        : id === 'basketball'
          ? `单场最高 ${state.stats.bestBasketball} 分`
          : `单场最多 ${state.stats.bestFootball} 球`;
      const recs = (state.records && state.records[id]) || [];
      const rankHtml = recs.length
        ? `<div class="si-rank">排行榜：${recs.slice(0, 3).map((r, i) => `${i + 1}. ${r.v}`).join('　')}</div>`
        : '';
      return `
        <div class="skill-item ${isMain ? 'main' : ''}">
          <div class="si-icon">${iconFor(sp.icon)}</div>
          <div class="si-info">
            <div class="si-top">
              <span>${sp.name}</span>
              <span class="si-lv">Lv.${pr.level}</span>
              ${isMain ? '<span class="si-main-tag">主修</span>' : ''}
            </div>
            <div class="si-desc">${sp.desc} · ${best}</div>
            <div class="si-bar"><div style="width:${(pr.ratio * 100).toFixed(1)}%"></div></div>
            <div class="si-num">熟练度 ${pr.exp} / ${pr.need}</div>
            ${rankHtml}
          </div>
        </div>`;
    }).join('');
  }

  renderQuests() {
    this.el.questsBody.innerHTML = QUESTS.map((q, i) => {
      const status = questStatus(i);
      const icon = status === 'done' ? ICONS.check : status === 'active' ? ICONS.target : ICONS.lock;
      return `
        <div class="quest-item ${status}">
          <div class="qi-status">${icon}</div>
          <div class="qi-body">
            <div class="qi-title">${q.title}</div>
            <div class="qi-desc">${q.desc}</div>
            <div class="qi-reward">奖励：成长 +${q.reward.growth}${q.reward.exp ? ` · 熟练度 +${q.reward.exp}` : ''}</div>
          </div>
        </div>`;
    }).join('');
  }

  /* ===================== HUD ===================== */

  updateHud() {
    const g = growthInfo();
    this.el.txtTitle.textContent = g.title;
    this.el.txtGrowthLv.textContent = `Lv.${g.level}`;
    this.el.barGrowth.style.width = `${(g.ratio * 100).toFixed(1)}%`;
    this.el.txtGrowthNum.textContent = `成长 ${g.cur} / ${g.need}`;

    const sportId = state.mainSport || 'basketball';
    const sp = SPORTS[sportId];
    this.el.hudMainSport.innerHTML = state.mainSport
      ? `主修项目：<span class="ico-inline">${iconFor(sp.icon)}</span>${sp.name}`
      : '主修项目：未选择';

    const max = 100 + (g.level - 1) * 6;
    const staminaRatio = Math.max(0, Math.min(1, state.stamina / max));
    this.el.barStamina.style.width = `${(staminaRatio * 100).toFixed(1)}%`;
    this.el.barStamina.classList.toggle('low', staminaRatio < 0.25);
    this.el.txtStamina.textContent = `${Math.round(state.stamina)}`;

    const pr = skillProgress(sportId);
    this.el.txtSkillLabel.innerHTML = `<span class="ico-inline">${iconFor(sp.icon)}</span>${sp.name}熟练度`;
    this.el.barSkill.style.width = `${(pr.ratio * 100).toFixed(1)}%`;
    this.el.txtSkill.textContent = `Lv.${pr.level}`;

    const q = activeQuest();
    if (q) {
      this.el.qtName.textContent = q.title;
      this.el.qtDesc.textContent = q.desc;
      this.el.qtReward.textContent = `奖励：成长 +${q.reward.growth}${q.reward.exp ? ` · 熟练度 +${q.reward.exp}` : ''}`;
    } else {
      this.el.qtName.textContent = '主线已全部完成';
      this.el.qtDesc.textContent = '你已经是体育公园的传奇。';
      this.el.qtReward.textContent = '继续自由训练，冲击更高技能等级';
    }
  }

  setPrompt(text) {
    if (text === this.lastPrompt) return;
    this.lastPrompt = text;
    if (!text) {
      this.el.prompt.classList.add('hidden');
    } else {
      this.el.prompt.classList.remove('hidden');
      this.el.promptText.textContent = text;
    }
  }

  drawMinimap(player, npcPos) {
    const c = this.el.minimap;
    const g = c.getContext('2d');
    const W = c.width;
    const H = c.height;
    const scale = W / 300;
    const cx = W / 2;
    const cy = H / 2;
    const px = (x) => cx + x * scale;
    const pz = (z) => cy + z * scale;

    g.clearRect(0, 0, W, H);
    g.fillStyle = '#152238';
    g.fillRect(0, 0, W, H);

    // 草坪网格
    g.strokeStyle = 'rgba(90,140,110,0.12)';
    g.lineWidth = 1;
    for (let i = -150; i <= 150; i += 30) {
      g.beginPath(); g.moveTo(px(i), 0); g.lineTo(px(i), H); g.stroke();
      g.beginPath(); g.moveTo(0, pz(i)); g.lineTo(W, pz(i)); g.stroke();
    }

    // 广场
    g.fillStyle = 'rgba(154,163,173,0.45)';
    g.beginPath(); g.arc(px(0), pz(0), 17 * scale, 0, Math.PI * 2); g.fill();

    // 篮球场
    g.fillStyle = 'rgba(59,130,246,0.62)';
    g.fillRect(px(LAYOUT.basketball.center.x - 7.5), pz(LAYOUT.basketball.center.z - 14),
      15 * scale, 28 * scale);

    // 足球场
    g.fillStyle = 'rgba(52,211,153,0.55)';
    g.fillRect(px(LAYOUT.football.center.x - 13), pz(LAYOUT.football.center.z - 20),
      26 * scale, 40 * scale);

    // 羽毛球场
    g.fillStyle = 'rgba(52,211,153,0.55)';
    g.fillRect(
      px(LAYOUT.badminton.center.x - LAYOUT.badminton.length / 2),
      pz(LAYOUT.badminton.center.z - LAYOUT.badminton.width / 2),
      LAYOUT.badminton.length * scale,
      LAYOUT.badminton.width * scale
    );

    // 教练
    if (npcPos) {
      g.fillStyle = '#67e8f9';
      g.beginPath(); g.arc(px(npcPos.x), pz(npcPos.z), 2.4, 0, Math.PI * 2); g.fill();
    }

    // 玩家
    const mx = px(player.x);
    const my = pz(player.z);
    g.fillStyle = 'rgba(255,138,43,0.18)';
    g.beginPath(); g.arc(mx, my, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ff8a2b';
    g.beginPath(); g.arc(mx, my, 3.6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffd08a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(mx, my);
    g.lineTo(mx + Math.sin(player.facing) * 9, my + Math.cos(player.facing) * 9);
    g.stroke();
  }

  /* ===================== 体育 HUD ===================== */

  sportTop({ icon, name, sub, score, scoreLabel }) {
    this.el.spIcon.innerHTML = iconFor(icon);
    this.el.spName.textContent = name;
    this.el.spSub.textContent = sub;
    this.el.spScore.innerHTML = `${score}<small>${scoreLabel || ''}</small>`;
  }

  sportTip(text) {
    this.el.sportTip.textContent = text;
  }

  /** 常驻玩法教程：进入项目时渲染，整个训练期间一直显示 */
  showSportGuide(id, isTouch, trainMode = 'free') {
    const guide = SPORT_GUIDES[id];
    if (!guide) {
      this.el.sportGuide.classList.add('hidden');
      return;
    }
    const rows = (isTouch ? guide.mobile : guide.desktop)
      .map(([key, text]) => `<div class="sg-row"><span class="sg-key">${key}</span><span class="sg-txt">${text}</span></div>`)
      .join('');
    const aiRow = trainMode === 'ai'
      ? `<div class="sg-row sg-ai"><span class="sg-key">AI</span><span class="sg-txt">贴身抢断 · 难度：${aiDiffLabel(id)}</span></div>`
      : '';
    this.el.sportGuide.innerHTML = `<div class="sg-title">玩法</div>${rows}${aiRow}`;
    this.el.sportGuide.classList.remove('hidden');
  }

  showPower(show) {
    this.el.powerWrap.classList.toggle('hidden', !show);
  }

  setPower(value, perfectStart = null, perfectEnd = null) {
    const pct = Math.max(0, Math.min(1, value)) * 100;
    this.el.pwFill.style.width = `${pct}%`;
    this.el.pwMarker.style.left = `${pct}%`;
    this.el.pwValue.textContent = `${Math.round(pct)}%`;
    if (perfectStart != null && perfectEnd != null) {
      this.el.pwPerfect.style.display = 'block';
      this.el.pwPerfect.style.left = `${Math.max(0, perfectStart) * 100}%`;
      this.el.pwPerfect.style.width = `${Math.max(0, perfectEnd - perfectStart) * 100}%`;
    } else {
      this.el.pwPerfect.style.display = 'none';
    }
  }

  showSprintHud() {}

  setCadence() {}

  flashCadenceKey() {}

  setSprintDist() {}

  setCountdown(text) {
    const el = this.el.countdown;
    if (text == null) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.textContent = text;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }

  /* ===================== 通知 ===================== */

  toast(msg, type = '') {
    // 去重：短时间内相同提示不重复弹出
    const now = performance.now();
    if (msg === this.lastToastMsg && now - this.lastToastAt < 1600) return;
    this.lastToastMsg = msg;
    this.lastToastAt = now;

    const div = document.createElement('div');
    div.className = `toast ${type}`;
    div.textContent = msg;
    this.el.toasts.appendChild(div);
    // 最多同时保留 3 条，超出时移除最早的
    while (this.el.toasts.children.length > 3) {
      this.el.toasts.firstElementChild.remove();
    }
    setTimeout(() => {
      div.classList.add('out');
      setTimeout(() => div.remove(), 280);
    }, 1700);

    // 弹通知时暂时隐藏顶部操作提示，避免中间文字堆叠
    this.toastCount = (this.toastCount || 0) + 1;
    document.body.classList.add('toasting');
    setTimeout(() => {
      this.toastCount -= 1;
      if (this.toastCount <= 0) {
        this.toastCount = 0;
        document.body.classList.remove('toasting');
      }
    }, 1900);
  }
}
