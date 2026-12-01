import { CONFIG, ITEMS, QUESTS } from './data.js';

export class State {
  constructor(){
    this.reset();
  }
  reset(){
    this.time=(CONFIG.startHour/24);     // 0..1
    this.day=1;
    this.stats={hp:100,hunger:100,thirst:100,stamina:100};
    this.inv={};                          // id -> count
    this.flags={};
    this.quests=QUESTS.map(q=>({...q, status:'active', progress:0, rewarded:false}));
    this.selected=null;                   // 选中的快捷栏物品 id
    this.dead=false;
    this.deathReason='';
    this.nearCampfire=false;
  }

  // ----- 时间 -----
  tick(dt, player, world, onDeath){
    if(this.dead) return;
    this.time+=dt/CONFIG.dayLengthSec;
    while(this.time>=1){ this.time-=1; this.day++; if(this.day>=2) this.flags.survived_day2=true; }
    const s=this.stats;
    // 消耗
    s.hunger=Math.max(0, s.hunger - 0.55*dt);
    s.thirst=Math.max(0, s.thirst - 0.70*dt);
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

  // ----- 物品 -----
  addItem(id,n=1){
    const def=ITEMS[id]; if(!def) return;
    this.inv[id]=(this.inv[id]||0)+n;
  }
  removeItem(id,n=1){
    if(!this.hasItem(id,n)) return false;
    this.inv[id]-=n;
    if(this.inv[id]<=0) delete this.inv[id];
    return true;
  }
  hasItem(id,n=1){ return (this.inv[id]||0)>=n; }
  count(id){ return this.inv[id]||0; }

  // 丢弃：返回实际丢弃数量（方便 world 生成掉落物）
  drop(id,n=1){
    if(!this.hasItem(id,n)) return 0;
    if(!this.removeItem(id,n)) return 0;
    return n;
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

  // ----- 任务 -----
  updateQuests(){
    for(const q of this.quests){
      if(q.status!=='active') continue;
      const g=q.goal;
      if(g.type==='item'){
        q.progress=this.count(g.item);
        if(q.progress>=g.count) this.finishQuest(q);
      } else if(g.type==='flag'){
        if(this.flags[g.flag]) this.finishQuest(q);
      }
    }
  }
  finishQuest(q){
    q.status='done'; q.progress=q.goal.type==='item'?q.goal.count:1;
    if(!q.rewarded && q.reward?.items){
      for(const [id,n] of Object.entries(q.reward.items)) this.addItem(id,n);
      q.rewarded=true;
    }
  }
  get activeQuest(){ return this.quests.find(q=>q.status==='active')||null; }

  hour(){ return Math.floor(this.time*24); }
  minute(){ return Math.floor((this.time*24 - this.hour())*60); }
}
