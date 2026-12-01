import { CONFIG, ITEMS, HOTBAR, RECIPES } from './data.js';

const $=id=>document.getElementById(id);

export class UI {
  constructor(state, world, player){
    this.state=state;this.world=world;this.player=player;
    this.mini=$('minimap').getContext('2d');
    this.toastTimer=0;
    this.sfx=null;          // 由 main.js 注入音效模块
    this._hotSig='';
    this.bindHotbar();
    this.bindPanels();
  }

  bindHotbar(){
    const hb=$('hotbar');
    // 左键：选中该格
    hb.addEventListener('click',e=>{
      const slot=e.target.closest('.hot-slot'); if(!slot) return;
      this.selectHot(parseInt(slot.dataset.i));
    });
    // 右键：直接使用该格物品
    hb.addEventListener('contextmenu',e=>{
      const slot=e.target.closest('.hot-slot'); if(!slot) return;
      e.preventDefault();
      this.useSlot(parseInt(slot.dataset.i));
    });
    // 拖拽：从快捷栏拖出（用于调换位置）
    hb.addEventListener('dragstart',e=>{
      const slot=e.target.closest('.hot-slot'); if(!slot) return;
      const i=parseInt(slot.dataset.i);
      const id=this.state.hotbar[i];
      if(!id || this.state.count(id)<=0){ e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain','hot:'+i);
      e.dataTransfer.effectAllowed='move';
    });
    hb.addEventListener('dragover',e=>{
      if(e.target.closest('.hot-slot')){ e.preventDefault(); e.dataTransfer.dropEffect='move'; }
    });
    hb.addEventListener('drop',e=>{
      const slot=e.target.closest('.hot-slot'); if(!slot) return;
      e.preventDefault();
      const to=parseInt(slot.dataset.i);
      const data=e.dataTransfer.getData('text/plain');
      if(data.startsWith('hot:')) this.swapHot(parseInt(data.slice(4)),to);
      else if(data.startsWith('item:')) this.assignHot(to,data.slice(5));
      else if(data.startsWith('store:')) this.assignHot(to,data.slice(6));
    });
  }
  // 注意：btn-resume 和 [data-close] 的"关闭面板 + 恢复 paused + 重锁 pointer"
  // 必须在 main.js 中绑定（因为涉及全局 paused 状态和 pointer lock）。
  // 这里只暴露纯 DOM 关闭方法 closePanels()。
  bindPanels(){}

  showHUD(){
    $('hud-stats').classList.remove('hidden');
    $('hud-top').classList.remove('hidden');
    $('minimap-wrap').classList.remove('hidden');
    $('quest-tracker').classList.remove('hidden');
    $('hotbar').classList.remove('hidden');
    if(this.player.mode!=='god') $('crosshair').classList.remove('hidden');
  }
  hideHUD(){
    ['hud-stats','hud-top','minimap-wrap','quest-tracker','hotbar','crosshair','interact-prompt']
      .forEach(id=>$(id).classList.add('hidden'));
  }

  update(dt){
    const s=this.state.stats;
    const set=(id,val,max=100)=>{ const el=$(id); if(el){el.style.width=(val/max*100)+'%';} };
    set('bar-hp',s.hp);$('val-hp').textContent=Math.round(s.hp);
    set('bar-hunger',s.hunger);$('val-hunger').textContent=Math.round(s.hunger);
    set('bar-thirst',s.thirst);$('val-thirst').textContent=Math.round(s.thirst);
    set('bar-stam',s.stamina);$('val-stam').textContent=Math.round(s.stamina);

    // 准星仅非上帝视角
    $('crosshair').classList.toggle('hidden', this.player.mode==='god');

    // 时间
    const hh=String(this.state.hour()).padStart(2,'0');
    const mm=String(this.state.minute()).padStart(2,'0');
    const dayLight=Math.max(0, Math.sin(this.state.time*Math.PI*2 - Math.PI/2));
    const icon=dayLight>0.6?'☀':dayLight>0.12?'🌇':'🌙';
    $('icon-time').textContent=icon;
    $('txt-time').textContent=`第 ${this.state.day} 天 · ${hh}:${mm}`;
    $('txt-pos').textContent=`📍 ${this.world.locationName(this.player.pos)}`;

    // 任务追踪
    const aq=this.state.activeQuest;
    const tb=$('quest-tracker-body');
    if(aq){
      let prog='';
      if(aq.goal.type==='item') prog=`${Math.min(aq.progress||0,aq.goal.count)} / ${aq.goal.count}`;
      else prog=(aq.status==='done')?'已完成':'进行中';
      tb.innerHTML=`<div><b style="color:var(--text)">${aq.name}</b></div><div>${aq.desc}</div><div class="qp" style="color:var(--gold)">进度：${prog}</div>`;
    } else {
      tb.innerHTML=`<div style="color:var(--stam)">✓ 所有任务已完成</div><div style="margin-top:4px">继续自由探索、生存下去吧。</div>`;
    }

    this.renderHotbar();
    this.drawMinimap();
  }

  renderHotbar(){
    const hb=$('hotbar');
    const list=this.state.hotbar||HOTBAR;
    // 内容签名：避免每帧重建 DOM
    let sig='';
    for(let i=0;i<8;i++){ const id=list[i]; sig+= (id?`${id}:${this.state.totalCount(id)}`:'')+'|'; }
    sig+='#'+this.state.selected;
    if(sig===this._hotSig) return;
    this._hotSig=sig;
    let html='';
    for(let i=0;i<8;i++){
      const id=list[i];
      const def=id?ITEMS[id]:null;
      const cnt=id?this.state.totalCount(id):0;
      const has=def&&cnt>0;                       // 没拥有的物品 → 空槽留白
      const active=(this.state.selected===i&&has)?'active':'';
      if(has){
        html+=`<div class="hot-slot has ${active}" data-i="${i}" data-id="${id}" draggable="true"><span class="num">${i+1}</span><span class="ico">${def.icon}</span><span class="cnt">${cnt}</span></div>`;
      } else {
        html+=`<div class="hot-slot empty ${active}" data-i="${i}"><span class="num">${i+1}</span></div>`;
      }
    }
    hb.innerHTML=html;
  }
  selectHot(i){
    const id=this.state.hotbar[i];
    if(!id || this.state.totalCount(id)<=0){ this.state.selected=null; this.renderHotbar(); return; }
    // 同格再次选中 → 取消
    if(this.state.selected===i){ this.state.selected=null; this.renderHotbar(); this.toast('取消选中',''); return; }
    this.state.selected=i; this.renderHotbar();
    const def=ITEMS[id]; const cnt=this.state.totalCount(id);
    this.toast(`选中：${def.icon} ${def.name}（×${cnt}）`,'');
    if(this.sfx) this.sfx.ui();
  }
  // 右键快捷栏：直接使用
  useSlot(i){
    const id=this.state.hotbar[i];
    if(!id || this.state.totalCount(id)<=0){ this.toast('这个槽位是空的',''); return; }
    const def=ITEMS[id];
    if(!def.use){ this.toast(`${def.name} 不能直接使用`,''); return; }
    if(this.state.useItem(id)){
      this.toast(`使用了 ${def.name}`,'good');
      if(this.sfx) this.sfx.eat();
      this._hotSig=''; this.renderHotbar();
    }
  }
  // 右键画面：使用当前选中槽的物品
  useSelected(){
    if(this.state.selected==null){ this.toast('先用数字键或点击选中一个可食用物品',''); return; }
    this.useSlot(this.state.selected);
  }
  swapHot(a,b){
    if(a===b) return;
    const h=this.state.hotbar;
    const t=h[a]; h[a]=h[b]; h[b]=t;
    if(this.state.selected===a) this.state.selected=b;
    else if(this.state.selected===b) this.state.selected=a;
    this.renderHotbar();
    this.toast('已调换快捷栏位置','');
    if(this.sfx) this.sfx.ui();
  }
  assignHot(slot,id){
    const h=this.state.hotbar;
    const exist=h.indexOf(id);
    if(exist>=0&&exist!==slot) h[exist]=null;   // 同一物品不重复占两个槽
    h[slot]=id;
    this.renderHotbar();
    this.toast(`已将 ${ITEMS[id].name} 放入快捷栏 ${slot+1}`,'good');
    if(this.sfx) this.sfx.ui();
  }

  drawMinimap(){
    const ctx=this.mini, size=180, half=size/2;
    const W=CONFIG.worldSize; // ±200
    const scale=size/(W*2);   // 0.45
    ctx.clearRect(0,0,size,size);
    ctx.fillStyle='#1a2536';ctx.fillRect(0,0,size,size);
    const toMap=(x,z)=>({x:(x+W)*scale, y:(z+W)*scale});
    // 湖
    const lk=this.world.lake; const lp=toMap(lk.x,lk.z);
    ctx.fillStyle='#3f86d8';ctx.beginPath();ctx.arc(lp.x,lp.y,lk.r*scale,0,Math.PI*2);ctx.fill();
    // 镇子
    const tc=toMap(0,0);
    ctx.fillStyle='rgba(140,115,80,.6)';ctx.fillRect(tc.x-30*scale,tc.y-30*scale,60*scale,60*scale);
    // 建筑
    ctx.fillStyle='#c9a876';
    for(const m of this.world.solidMeshes){
      // 只画较大的（房子）— 用网格世界位置
      const p=m.position; if(!p) continue;
      const mp=toMap(p.x,p.z);
      // 简单根据尺寸判断：高度>3 视为建筑？直接画小方块
      ctx.fillRect(mp.x-2,mp.y-2,4,4);
    }
    // 可交互物（树/丛/石）小点
    for(const it of this.world.interactables){
      const mp=toMap(it.pos.x,it.pos.z);
      if(it.type==='tree'){ctx.fillStyle='#2f7d32';ctx.fillRect(mp.x-1,mp.y-1,2,2);}
      else if(it.type==='campfire'){ctx.fillStyle='#ff7a18';ctx.beginPath();ctx.arc(mp.x,mp.y,2.5,0,Math.PI*2);ctx.fill();}
    }
    // NPC
    for(const n of this.world.npcs){
      const mp=toMap(n.pos.x,n.pos.z);
      ctx.fillStyle='#fbbf24';ctx.beginPath();ctx.arc(mp.x,mp.y,2.5,0,Math.PI*2);ctx.fill();
    }
    // 动物
    for(const a of this.world.animals){
      if(a.hp<=0) continue;
      const mp=toMap(a.pos.x,a.pos.z);
      ctx.fillStyle='#c97d5b';ctx.fillRect(mp.x-1.5,mp.y-1.5,3,3);
    }
    // 掉落物
    for(const d of this.world.dropped){
      const mp=toMap(d.pos.x,d.pos.z);
      ctx.fillStyle='#4ade80';ctx.beginPath();ctx.arc(mp.x,mp.y,1.8,0,Math.PI*2);ctx.fill();
    }
    // 玩家
    const pp=toMap(this.player.pos.x,this.player.pos.z);
    ctx.save();ctx.translate(pp.x,pp.y);ctx.rotate(-this.player.yaw);
    ctx.fillStyle='#22d3ee';
    ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(4,4);ctx.lineTo(-4,4);ctx.closePath();ctx.fill();
    ctx.restore();
    // 边框
    ctx.strokeStyle='rgba(148,163,184,.3)';ctx.strokeRect(0.5,0.5,size-1,size-1);
  }

  // ---- 通知 ----
  toast(text, kind=''){
    const wrap=$('toasts');
    const el=document.createElement('div');
    el.className='toast '+kind; el.textContent=text;
    wrap.appendChild(el);
    setTimeout(()=>el.remove(),3000);
  }

  // ---- 交互提示 ----
  // keyHint: 'E' / 'F' / 'LMB' / 'none' — LMB 显示成鼠标图标样式
  setInteract(label, keyHint='E'){
    const box=$('interact-prompt');
    if(!label){ box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    // 按键样式：LMB 画成鼠标按钮
    const keyEl=box.querySelector('.key');
    if(keyHint==='LMB'){ keyEl.textContent='☘'; keyEl.title='左键长按'; keyEl.style.fontSize='16px'; }
    else if(keyHint==='F'){ keyEl.textContent='F'; keyEl.title='拾取'; keyEl.style.fontSize='14px'; }
    else { keyEl.textContent=keyHint; keyEl.title=''; keyEl.style.fontSize='14px'; }
    $('interact-text').textContent=label;
  }

  // ---- 面板 ----
  // ---- 仓库面板（B 键）：人物状态 + 仓库 + 背包 + 快捷栏 ----
  openStorage(){
    this.closePanels();
    $('panel-layer').classList.remove('hidden');
    $('panel-storage').style.display='flex';
    // 下方快捷栏浮到面板之上，便于拖拽
    $('hotbar').classList.add('panel-mode');
    this._hotSig=''; this.renderHotbar();
    this.renderStorage();
    this.renderInventory();
    this.renderCharStats();
  }
  renderCharStats(){
    const s=this.state.stats;
    const set=(id,v)=>{ const el=$(id); if(el) el.textContent=Math.round(v); };
    set('cs-hp',s.hp); set('cs-hunger',s.hunger); set('cs-thirst',s.thirst); set('cs-stam',s.stamina);
    const bar=(id,v)=>{ const el=$(id); if(el){ el.style.width=Math.max(0,Math.min(100,v))+'%'; } };
    bar('cs-bar-hp',s.hp); bar('cs-bar-hunger',s.hunger); bar('cs-bar-thirst',s.thirst); bar('cs-bar-stam',s.stamina);
    const hh=String(this.state.hour()).padStart(2,'0'), mm=String(this.state.minute()).padStart(2,'0');
    const done=this.state.quests.filter(q=>q.status==='done').length;
    const meta=$('char-meta');
    if(meta) meta.innerHTML=`第 ${this.state.day} 天 · ${hh}:${mm}<br>${this.world.locationName(this.player.pos)}<br>任务完成 ${done}/${this.state.quests.length}`;
  }
  renderStorage(){
    const grid=$('storage-grid'); if(!grid) return;
    const ids=Object.keys(this.state.storage);
    let html='';
    for(let i=0;i<24;i++){
      const id=ids[i];
      if(id){ const def=ITEMS[id]; const cnt=this.state.storage[id];
        html+=`<div class="inv-slot has store-slot" data-id="${id}" draggable="true" title="拖到背包或快捷栏"><span class="ico">${def.icon}</span><span class="cnt">${cnt}</span></div>`;
      } else html+=`<div class="inv-slot"></div>`;
    }
    grid.innerHTML=html;
    grid.querySelectorAll('.store-slot').forEach(s=>{
      s.addEventListener('click',()=>this.showItemDetail(s.dataset.id));
      s.addEventListener('dragstart',e=>{ e.dataTransfer.setData('text/plain','store:'+s.dataset.id); e.dataTransfer.effectAllowed='copy'; });
    });
    // 背包/快捷栏 → 仓库
    grid.ondragover=e=>{ e.preventDefault(); };
    grid.ondrop=e=>{
      e.preventDefault();
      const data=e.dataTransfer.getData('text/plain');
      if(data.startsWith('item:')){
        const id=data.slice(5); const m=this.state.moveToStorage(id);
        if(m>0){ this.toast(`存入仓库 ${ITEMS[id].name}×${m}`,'good'); if(this.sfx) this.sfx.ui(); }
        this._hotSig=''; this.renderStorage(); this.renderInventory(); this.renderHotbar();
      } else if(data.startsWith('hot:')){
        const i=parseInt(data.slice(4)); const id=this.state.hotbar[i];
        if(id){
          this.state.hotbar[i]=null;
          const m=this.state.moveToStorage(id);
          if(m>0) this.toast(`存入仓库 ${ITEMS[id].name}×${m}`,'good');
          this._hotSig=''; this.renderHotbar(); this.renderStorage(); this.renderInventory();
        }
      }
    };
  }
  openInventory(){ this.openStorage(); }   // 兼容旧调用
  openQuests(){
    this.closePanels();
    $('panel-layer').classList.remove('hidden');
    $('panel-quest').style.display='block';
    this.renderQuests();
  }
  openPause(){
    this.closePanels();
    $('panel-layer').classList.remove('hidden');
    $('panel-pause').style.display='block';
  }
  closePanels(){
    $('panel-layer').classList.add('hidden');
    document.querySelectorAll('.panel').forEach(p=>p.style.display='none');
    $('hotbar').classList.remove('panel-mode');
    this._hotSig='';
  }
  isPanelOpen(){ return !$('panel-layer').classList.contains('hidden'); }

  renderInventory(){
    const grid=$('inv-grid'); let html='';
    const ids=Object.keys(this.state.inv);
    for(let i=0;i<18;i++){
      const id=ids[i];
      if(id){ const def=ITEMS[id]; const cnt=this.state.count(id);
        html+=`<div class="inv-slot has" data-id="${id}" draggable="true" title="拖到下方快捷栏可替换"><span class="ico">${def.icon}</span><span class="cnt">${cnt}</span></div>`;
      } else { html+=`<div class="inv-slot"></div>`; }
    }
    grid.innerHTML=html;
    grid.querySelectorAll('.inv-slot.has').forEach(s=>{
      s.addEventListener('click',()=>this.showItemDetail(s.dataset.id));
      s.addEventListener('dragstart',e=>{
        e.dataTransfer.setData('text/plain','item:'+s.dataset.id);
        e.dataTransfer.effectAllowed='copy';
      });
    });
    // 仓库 → 背包；快捷栏 → 移出快捷栏
    grid.ondragover=e=>{ e.preventDefault(); };
    grid.ondrop=e=>{
      e.preventDefault();
      const data=e.dataTransfer.getData('text/plain');
      if(data.startsWith('store:')){
        const id=data.slice(6); const m=this.state.takeFromStorage(id);
        if(m>0){ this.toast(`从仓库取出 ${ITEMS[id].name}×${m}`,'good'); if(this.sfx) this.sfx.ui(); }
        this._hotSig=''; this.renderStorage(); this.renderInventory(); this.renderHotbar();
      } else if(data.startsWith('hot:')){
        const i=parseInt(data.slice(4));
        if(this.state.hotbar[i]){ this.state.hotbar[i]=null; this._hotSig=''; this.renderHotbar(); }
      }
    };
    $('inv-detail').innerHTML=`<span style="color:var(--mute)">点击查看详情 · 拖到上方仓库或下方快捷栏即可移动</span>`;
    this.renderCrafting();
  }
  renderCrafting(){
    const box=$('craft-list'); if(!box) return;
    let html='';
    for(const r of RECIPES){
      const can=this.state.canCraft(r);
      const needs=Object.entries(r.need).map(([id,n])=>{
        const has=this.state.count(id);
        return `<span class="need ${has>=n?'ok':'no'}">${ITEMS[id].icon}${ITEMS[id].name} ${has}/${n}</span>`;
      }).join('');
      html+=`<div class="craft-row">
        <div class="craft-info"><b>${r.icon} ${r.name}</b><small>${r.desc}</small></div>
        <div class="craft-need">${needs}</div>
        <button class="craft-btn" data-r="${r.id}" ${can?'':'disabled'}>制作</button>
      </div>`;
    }
    box.innerHTML=html;
    box.querySelectorAll('.craft-btn').forEach(b=>b.addEventListener('click',()=>{
      const res=this.state.craft(b.dataset.r);
      this.toast(res.msg, res.ok?'good':'bad');
      if(res.ok){ if(this.sfx) this.sfx.craft(); this._hotSig=''; this.renderInventory(); }
      else if(this.sfx) this.sfx.ui();
    }));
  }
  showItemDetail(id){
    const def=ITEMS[id]; if(!def) return;
    let useBtn='';
    if(def.use) useBtn=`<br/><button id="btn-use">使用 / 食用</button>`;
    $('inv-detail').innerHTML=`<b>${def.icon} ${def.name}</b> × ${this.state.count(id)}<br/><span style="color:var(--dim)">${def.desc}</span>${useBtn}`;
    const b=$('btn-use'); if(b) b.addEventListener('click',()=>{
      if(this.state.useItem(id)){
        this.toast(`使用了 ${def.name}`,'good');
        if(this.sfx) this.sfx.eat();
        this._hotSig=''; this.renderInventory(); this.showItemDetail(id);
      }
    });
  }
  renderQuests(){
    const list=$('quest-list'); let html='';
    for(const q of this.state.quests){
      const done=q.status==='done';
      let prog='';
      if(q.goal.type==='item') prog=`进度：${Math.min(q.progress||0,q.goal.count)} / ${q.goal.count}`;
      else prog=done?'✓ 已完成':'进行中';
      html+=`<div class="q-item ${done?'done':''}">
        <div class="qn">${done?'✓ ':'▸ '}${q.name}</div>
        <div class="qd">${q.desc}</div>
        <div class="qp">${prog}</div>
        <div class="qd">提示：${q.hint}</div>
      </div>`;
    }
    list.innerHTML=html;
  }

  // ---- 对话 ----
  showDialogue(name, text, choices, onChoose){
    $('dialogue').classList.remove('hidden');
    $('dlg-name').textContent=name;
    $('dlg-text').textContent=text;
    const c=$('dlg-choices'); c.innerHTML='';
    choices.forEach((ch,i)=>{
      const b=document.createElement('button'); b.textContent=ch.label;
      b.addEventListener('click',()=>onChoose(i));
      c.appendChild(b);
    });
  }
  hideDialogue(){ $('dialogue').classList.add('hidden'); }
  isDialogueOpen(){ return !$('dialogue').classList.contains('hidden'); }

  // ---- 死亡 ----
  showDeath(reason){ $('death-reason').textContent=reason; $('death-screen').classList.remove('hidden'); }
  hideDeath(){ $('death-screen').classList.add('hidden'); }

  flashDamage(){ const v=$('damage-vignette'); v.style.opacity=1; setTimeout(()=>v.style.opacity=0,250); }
}
