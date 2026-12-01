import { CONFIG, ITEMS, QUESTS, HOTBAR, RECIPES } from './data.js';

const SAVE_KEY='greenfield_save_v1';

export class State {
  constructor(){
    this.reset();
  }
  reset(){
    this.time=(CONFIG.startHour/24);     // 0..1
    this.day=1;
    this.stats={hp:100,hunger:100,thirst:100,stamina:100};
    this.inv={water:1,berry:3};                        // 背包（随身）
    this.storage={wood:12,stone:10,fiber:6,meat_raw:2,bandage:1}; // 仓库（家里）
    this.gained={};                       // 累计"获得"数量（任务进度用，仓库库存不算）
    this.flags={};
    this.quests=QUESTS.map(q=>({...q, status:'active', progress:0, rewarded:false}));
    // 快捷栏：只有真正拥有的物品才占位，其余是空槽
    this.hotbar=[null,null,null,null,null,null,null,null];
    this._autoFillHotbar();
    this.selected=null;                   // 当前选中的槽位索引
    this.dead=false;
    this.deathReason='';
    this.nearCampfire=false;
  }
  _autoFillHotbar(){
    for(const id of Object.keys(this.inv)){
      if((this.inv[id]||0)<=0) continue;
      if(this.hotbar.includes(id)) continue;
      const e=this.hotbar.indexOf(null);
      if(e>=0) this.hotbar[e]=id;
    }
  }

  // 当前选中的物品 id（没有物品的槽位视为未选中）
  get selectedItem(){
    if(this.selected==null) return null;
    const id=this.hotbar[this.selected];
    return (id && this.hasItem(id,1))?id:null;
  }

  // ----- 时间 -----
  tick(dt, player, world, onDeath){
    if(this.dead) return;
    this.time+=dt/CONFIG.dayLengthSec;
    while(this.time>=1){ this.time-=1; this.day++; if(this.day>=2) this.flags.survived_day2=true; }
    const s=this.stats;
    // 消耗（按 600 秒一昼夜重新平衡）
    s.hunger=Math.max(0, s.hunger - 0.18*dt);
    s.thirst=Math.max(0, s.thirst - 0.24*dt);
    // 体力
    if(player.sprinting && player.moving){
      s.stamina=Math.max(0, s.stamina - 26*dt);
      if(s.stamina<=0) player.sprinting=false;
    } else {
      s.stamina=Math.min(100, s.stamina + (player.moving?10:20)*dt);
    }
    // 饥饿/口渴伤害
    if(s.hunger<=0){ s.hp=Math.max(0, s.hp - 1.6*dt); }
    if(s.thirst<=0){ s.hp=Math.max(0, s.hp - 2.2*dt); }
    // 夜晚寒冷（离篝火近则免伤）
    const dayLight=Math.max(0, Math.sin(this.time*Math.PI*2 - Math.PI/2));
    if(dayLight<0.12 && !this.nearCampfire){ s.hp=Math.max(0, s.hp - 0.35*dt); }
    // 饱腹回血
    if(s.hunger>35 && s.thirst>35 && s.hp>0){ s.hp=Math.min(100, s.hp + 0.7*dt); }

    if(s.hp<=0){ this.dead=true; this.deathReason='你没能撑过去……'; onDeath&&onDeath(this.deathReason); }
    this.updateQuests();
  }

  // ----- 物品（背包 + 仓库）-----
  addItem(id,n=1){
    const def=ITEMS[id]; if(!def||n<=0) return;
    const wasZero=this.totalCount(id)<=0;
    this.inv[id]=(this.inv[id]||0)+n;
    this.gained[id]=(this.gained[id]||0)+n;   // 只统计真正"获得"的（采集/打猎/奖励）
    // 新获得的物品自动放进第一个空快捷栏槽
    if(wasZero && !this.hotbar.includes(id)){
      const e=this.hotbar.indexOf(null);
      if(e>=0) this.hotbar[e]=id;
    }
  }
  storageCount(id){ return this.storage[id]||0; }
  totalCount(id){ return (this.inv[id]||0)+(this.storage[id]||0); }
  hasItem(id,n=1){ return this.totalCount(id)>=n; }
  count(id){ return this.inv[id]||0; }   // 背包内数量（物品栏显示用）

  // 从"背包优先、仓库其次"扣除数量
  takeAny(id,n=1){
    if(n<=0 || this.totalCount(id)<n) return false;
    let need=n;
    const fromInv=Math.min(this.inv[id]||0, need);
    if(fromInv>0){ this.inv[id]-=fromInv; if(this.inv[id]<=0) delete this.inv[id]; need-=fromInv; }
    if(need>0){ this.storage[id]=(this.storage[id]||0)-need; if(this.storage[id]<=0) delete this.storage[id]; }
    this._syncHotbar(id);
    return true;
  }
  removeItem(id,n=1){ return n<=0?false:this.takeAny(id,n); }
  drop(id,n=1){ return this.takeAny(id,n)?n:0; }

  // 物品总量为 0 时，清掉快捷栏对它的引用
  _syncHotbar(id){
    if(this.totalCount(id)>0) return;
    for(let i=0;i<this.hotbar.length;i++) if(this.hotbar[i]===id) this.hotbar[i]=null;
    if(this.selected!=null && !this.hotbar[this.selected]) this.selected=null;
  }
  // 背包 → 仓库（整组，n 可限制）
  moveToStorage(id,n=Infinity){
    const have=this.inv[id]||0; const move=Math.min(have,n);
    if(move<=0) return 0;
    this.inv[id]-=move; if(this.inv[id]<=0) delete this.inv[id];
    this.storage[id]=(this.storage[id]||0)+move;
    this._syncHotbar(id);
    return move;
  }
  // 仓库 → 背包（整组）
  takeFromStorage(id,n=Infinity){
    const have=this.storage[id]||0; const move=Math.min(have,n);
    if(move<=0) return 0;
    this.storage[id]-=move; if(this.storage[id]<=0) delete this.storage[id];
    this.inv[id]=(this.inv[id]||0)+move;
    if(!this.hotbar.includes(id)){ const e=this.hotbar.indexOf(null); if(e>=0) this.hotbar[e]=id; }
    return move;
  }

  useItem(id){
    const def=ITEMS[id]; if(!def||!def.use) return false;
    if(!this.removeItem(id,1)) return false;
    const u=def.use;
    if(u.hunger) this.stats.hunger=Math.min(100,this.stats.hunger+u.hunger);
    if(u.thirst) this.stats.thirst=Math.min(100,this.stats.thirst+u.thirst);
    if(u.hp) this.stats.hp=Math.max(0,Math.min(100,this.stats.hp+u.hp));
    return true;
  }

  // 受到伤害（狼咬等），死亡判定由 tick 统一处理
  damage(n){ this.stats.hp=Math.max(0,this.stats.hp-n); }

  // ----- 制作 -----
  // 返回值：{ok:bool, msg:string}
  craft(recipeId){
    const r=RECIPES.find(x=>x.id===recipeId);
    if(!r) return {ok:false,msg:'没有这个配方'};
    for(const [id,n] of Object.entries(r.need)){
      if(!this.hasItem(id,n)) return {ok:false,msg:`材料不足：需要 ${ITEMS[id].name}×${n}`};
    }
    for(const [id,n] of Object.entries(r.need)) this.removeItem(id,n);
    for(const [id,n] of Object.entries(r.out)) this.addItem(id,n);
    this.flags.crafted_any=true;
    return {ok:true,msg:`制作成功：${r.name}`};
  }
  canCraft(r){
    return Object.entries(r.need).every(([id,n])=>this.hasItem(id,n));
  }

  // ----- 存档 -----
  save(){
    try{
      const data={
        v:3,   // 存档格式版本：旧版本存档会被忽略，避免快捷栏等结构错乱
        time:this.time, day:this.day, stats:{...this.stats},
        inv:{...this.inv}, storage:{...this.storage}, flags:{...this.flags},
        gained:{...this.gained},
        hotbar:this.hotbar.slice(), selected:this.selected,
        quests:this.quests.map(q=>({id:q.id,status:q.status,progress:q.progress,rewarded:q.rewarded})),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    }catch(e){ return false; }
  }
  // 返回 true 表示成功读取
  load(){
    try{
      const raw=localStorage.getItem(SAVE_KEY); if(!raw) return false;
      const d=JSON.parse(raw); if(!d||!d.stats) return false;
      if(d.v!==3){                          // 旧格式存档：丢弃，按新游戏开始
        localStorage.removeItem(SAVE_KEY);
        return false;
      }
      this.time=d.time??this.time; this.day=d.day??1;
      Object.assign(this.stats, d.stats);
      this.inv=d.inv||{}; this.flags=d.flags||{};
      if(d.storage && typeof d.storage==='object') this.storage=d.storage;
      if(d.gained && typeof d.gained==='object') this.gained=d.gained;
      if(Array.isArray(d.hotbar)&&d.hotbar.length===8) this.hotbar=d.hotbar.slice();
      this.selected=(typeof d.selected==='number')?d.selected:null;
      if(Array.isArray(d.quests)){
        for(const save of d.quests){
          const q=this.quests.find(x=>x.id===save.id);
          if(q){ q.status=save.status; q.progress=save.progress||0; q.rewarded=!!save.rewarded; }
        }
      }
      this.dead=false;
      return true;
    }catch(e){ return false; }
  }
  clearSave(){ try{ localStorage.removeItem(SAVE_KEY); }catch(e){} }

  // ----- 任务 -----
  updateQuests(){
    for(const q of this.quests){
      if(q.status!=='active') continue;
      const g=q.goal;
      if(g.type==='item'){
        q.progress=this.gained[g.item]||0;   // 用累计获得量，仓库库存不计
        if(q.progress>=g.count) this.finishQuest(q);
      } else if(g.type==='flag'){
        if(this.flags[g.flag]) this.finishQuest(q);
      }
    }
  }
  finishQuest(q){
    q.status='done'; q.progress=q.goal.type==='item'?q.goal.count:1;
    if(!q.rewarded && q.reward?.items){
      // 奖励直接入背包，不记入 gained（避免触发其他任务连锁完成）
      for(const [id,n] of Object.entries(q.reward.items)){
        this.inv[id]=(this.inv[id]||0)+n;
        if(!this.hotbar.includes(id)){ const e=this.hotbar.indexOf(null); if(e>=0) this.hotbar[e]=id; }
      }
      q.rewarded=true;
    }
  }
  get activeQuest(){ return this.quests.find(q=>q.status==='active')||null; }

  hour(){ return Math.floor(this.time*24); }
  minute(){ return Math.floor((this.time*24 - this.hour())*60); }
}
