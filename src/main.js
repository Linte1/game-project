import * as THREE from 'three';
import { CONFIG, ITEMS, HOTBAR } from './data.js';
import { World } from './world.js';
import { Player } from './player.js';
import { State } from './state.js';
import { UI } from './ui.js';
import { SFX } from './audio.js';

const canvas=document.getElementById('game');
const renderer=new THREE.WebGLRenderer({canvas, antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.0;

const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(72, window.innerWidth/window.innerHeight, 0.1, 1000);
camera.position.set(0,12,18);

const world=new World(scene);
const player=new Player(scene,camera,world);
const state=new State();
const ui=new UI(state,world,player);
const sfx=new SFX();
ui.sfx=sfx;
// 狼咬玩家：由 world.update 回调，只扣血（死亡判定仍在 state.tick）
world.onPlayerDamage=(n)=>{ state.damage(n); };
// 简单受伤音效：本帧生命掉超过 1 点就响一次
let _lastHp=100;

// ---- 输入 ----
const keys={};
const input={f:false,b:false,l:false,r:false,jump:false,sprint:false,dx:0,dy:0};
let started=false, paused=false, pointerLocked=false;

// 左键长按状态
let leftPressing=false, leftDownSince=0, longPressTriggered=false;

// 左键按住 → 触发 "LMB 长按" 交互（砍树/开采/采丛/开篝火/睡觉/取水/拾取掉落/攻击动物）
// 阈值：350ms
const LONG_PRESS_MS = 350;
// 能被长按触发的类型（npc 除外，NPC 走 E 对话；dropped 也可长按拾取）
function isLongPressable(type){
  return ['tree','bush','rock','chest','campfire','bed','drink','animal','dropped'].includes(type);
}
// 对应长按执行的动作
function doInteractLongPress(it){
  switch(it.type){
    case 'tree': return chopTree(it);
    case 'bush': return gatherBush(it);
    case 'rock': return mineRock(it);
    case 'chest': return openChest(it);
    case 'campfire': return cook(it);
    case 'bed': return sleep(it);
    case 'drink': return drink(it);
    case 'animal': return hitAnimalNow(it);
    case 'dropped': return pickupNow(it);
  }
}

// 动物攻击
const ANIMAL_NAME={rabbit:'野兔',deer:'鹿',wolf:'野狼'};
function hitAnimalNow(it){
  const a = it.data.animal; if(!a) return;
  world.hitAnimal(a, 1, player.pos);
  // 击退 + 朝向动物（让 mesh 朝玩家）
  const dx=a.pos.x-player.pos.x, dz=a.pos.z-player.pos.z;
  a.mesh.rotation.y = Math.atan2(dx, dz);
  sfx.hit();
  ui.toast(`打中了${ANIMAL_NAME[a.kind]||'动物'}`,'good');
  if(a.hp<=0){ ui.toast(`${ANIMAL_NAME[a.kind]||'动物'}被击杀！`,'good'); sfx.quest(); }
}
// 拾取单个掉落物
function pickupNow(it){
  const d=it.data.drop; if(!d) return;
  state.addItem(d.itemId, d.count);
  ui.toast(`拾取 ${ITEMS[d.itemId].name} ×${d.count}`,'good');
  sfx.pickup();
  world.removeDrop(d);
}

// ========== 状态门控 ==========
// 唯一 source of truth：游戏逻辑只在下面条件全满足时推进
function canPlay(){
  return started && !paused && !state.dead && !ui.isDialogueOpen() && !ui.isPanelOpen();
}

function enterPanel(mode){
  paused=true;
  document.exitPointerLock&&document.exitPointerLock();
  if(mode==='storage') ui.openStorage();
  else if(mode==='quest') ui.openQuests();
  else if(mode==='pause') ui.openPause();
}
function closePanelAndResume(){
  ui.closePanels();
  paused=false;
  tryLock();
}

function tryLock(){
  if(canvas.requestPointerLock){
    try{
      const p=canvas.requestPointerLock();
      // 新版浏览器返回 Promise，被拒绝时避免 unhandled rejection 红字
      if(p&&typeof p.catch==='function') p.catch(()=>{});
    }catch(e){}
    // 某些浏览器策略可能同步拒绝：下一帧确认状态
    setTimeout(()=>{
      if(!document.pointerLockElement && !ui.isPanelOpen() && !ui.isDialogueOpen() && !state.dead){
        // 真被拒绝了，安全回退：保持 paused=true 让面板可见（避免"画面不动+没面板"的死机感知）
        if(ui.openPause){ ui.openPause(); paused=true; }
      }
    }, 120);
  }
}

// ========== 按键 ==========
window.addEventListener('keydown',e=>{
  if(e.repeat) return;
  keys[e.code]=true;
  if(!started || state.dead){
    // 死亡界面只等 respawn 按钮，屏蔽其他键（除了 Esc 也没用）
    return;
  }
  // 对话中只允许 Esc 关闭
  if(ui.isDialogueOpen()){
    if(e.code==='Escape'){ ui.hideDialogue(); closePanelAndResume(); }
    return;
  }
  // 面板打开时只允许 Esc 关闭面板
  if(ui.isPanelOpen()){
    if(e.code==='Escape'){ closePanelAndResume(); }
    return;
  }
  if(e.code==='Escape'){
    // 游戏中：打开 pause 面板（paused=true + 退出 pointer lock）
    enterPanel('pause');
    return;
  }
  if(paused) return;
  // ===== 下面是正常游戏中的按键 =====
  if(e.code==='KeyV'){
    const m=player.cycleMode();
    ui.toast(`视角：${m==='third'?'第三人称':m==='first'?'第一人称':'上帝视角'}`,'gold');
  }
  if(e.code==='KeyB'){ enterPanel('storage'); return; }
  if(e.code==='KeyJ'){ enterPanel('quest'); return; }
  // E 键：只处理 NPC 对话 / 动物攻击（其他交互走左键长按）
  if(e.code==='KeyE'){
    const it=nearestInteract; if(!it) return;
    if(it.type==='npc') startDialogue(it.data.npc);
    else if(it.type==='animal') hitAnimalNow(it);
    else ui.toast('这个要用 左键长按 交互','');
    return;
  }
  // F：拾取附近所有掉落物
  if(e.code==='KeyF'){
    const got=world.pickupAll(player.pos, 3.0);
    if(Object.keys(got).length===0){ ui.toast('附近没有可拾取的东西',''); return; }
    for(const [id,n] of Object.entries(got)){ state.addItem(id,n); ui.toast(`拾取 ${ITEMS[id].name} ×${n}`,'good'); }
    sfx.pickup();
    return;
  }
  // G：丢弃 1 个选中的物品（没选中就丢物品栏里数量最多的）
  if(e.code==='KeyG'){
    let id=state.selectedItem;
    if(!id){
      let max=0;
      for(const [k,v] of Object.entries(state.inv||{})) if(v>max){max=v;id=k;}
      if(!id){ ui.toast('你没有东西可丢',''); return; }
    }
    const actual = state.drop(id, 1);
    if(actual<=0){ ui.toast('没有这个东西了',''); return; }
    // 从玩家位置稍微朝前丢一点（yaw 方向 +0.5）
    const dx=Math.sin(player.yaw)*0.5, dz=Math.cos(player.yaw)*0.5;
    world.addDrop(new THREE.Vector3(player.pos.x+dx, 0, player.pos.z+dz), id, actual);
    sfx.drop();
    ui.toast(`丢弃 ${ITEMS[id].name} ×${actual}`,'');
    return;
  }
  // 数字键只做"选中"，不再"自动使用" —— 避免切快捷栏时误吃
  if(e.code>='Digit1'&&e.code<='Digit8'){
    ui.selectHot(parseInt(e.code.slice(5))-1);
  }
});
window.addEventListener('keyup',e=>{keys[e.code]=false;});

// ========== 鼠标：左键长按触发交互 ==========
// 右键 = 使用当前选中的物品（喝水/吃东西）；全局屏蔽右键菜单
document.addEventListener('contextmenu',e=>{ if(started) e.preventDefault(); });
canvas.addEventListener('mousedown',e=>{
  if(!started||state.dead) return;
  if(ui.isPanelOpen()||ui.isDialogueOpen()) return;
  if(e.button===2){ ui.useSelected(); return; }   // 右键：吃喝
  if(e.button!==0) return; // 只看左键
  leftPressing=true; leftDownSince=performance.now(); longPressTriggered=false;
});
window.addEventListener('mouseup',e=>{
  if(e.button!==0) return;
  leftPressing=false;
});
// click 事件在 mouseup 之后触发；如果已经长按触发过交互 → 跳过，避免和 pointer lock 抢焦点
canvas.addEventListener('click',()=>{
  if(!started||state.dead) return;
  if(ui.isPanelOpen()||ui.isDialogueOpen()) return;
  if(longPressTriggered){ longPressTriggered=false; return; }
  tryLock();
});

// 统一处理"浏览器丢了 pointer lock"的场景：
// 只有当我们**没主动开面板**也**没对话**也**没死**时，才自动弹出 pause
// 这样能避免和手动 Esc 打开 pause 的状态机打架
document.addEventListener('pointerlockchange',()=>{
  pointerLocked=document.pointerLockElement===canvas;
  if(!pointerLocked && started && !state.dead && !ui.isPanelOpen() && !ui.isDialogueOpen()){
    paused=true;
    ui.openPause();
  }
});

document.addEventListener('mousemove',e=>{
  if(!pointerLocked) return;
  input.dx+=e.movementX||0; input.dy+=e.movementY||0;
});

window.addEventListener('resize',()=>{
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
});

// ---- 交互 ----
let nearestInteract=null;
function findNearestInteract(){
  let best=null, bestD=CONFIG.interactRange*CONFIG.interactRange;
  for(const it of world.interactables){
    const dx=it.pos.x-player.pos.x, dz=it.pos.z-player.pos.z;
    const d=dx*dx+dz*dz;
    if(d<bestD){ bestD=d; best=it; }
  }
  return best;
}
function doInteract(){
  const it=nearestInteract; if(!it){ return; }
  switch(it.type){
    case 'tree': return chopTree(it);
    case 'bush': return gatherBush(it);
    case 'rock': return mineRock(it);
    case 'chest': return openChest(it);
    case 'campfire': return cook(it);
    case 'bed': return sleep(it);
    case 'drink': return drink(it);
    case 'npc': return startDialogue(it.data.npc);
  }
}
function removeInteractable(it){
  const i=world.interactables.indexOf(it); if(i>=0) world.interactables.splice(i,1);
  if(it.mesh.parent) it.mesh.parent.remove(it.mesh);
  // 移除该物体对应的碰撞体（按中心距离匹配）
  world.colliders=world.colliders.filter(c=>{
    const cx=(c.minX+c.maxX)/2, cz=(c.minZ+c.maxZ)/2;
    return Math.hypot(cx-it.pos.x, cz-it.pos.z)>0.8;
  });
  const si=world.solidMeshes.indexOf(it.mesh); if(si>=0) world.solidMeshes.splice(si,1);
}

function chopTree(it){
  const hasAxe=state.hasItem('axe');
  const wood=hasAxe?2:1;
  state.addItem('wood',wood);
  state.stats.stamina=Math.max(0,state.stats.stamina-(hasAxe?5:9));
  it.data.hp--;
  sfx.chop();
  ui.toast(`获得 木头 ×${wood}${hasAxe?'（斧头加成）':''}`,'good');
  if(it.data.hp<=0){
    ui.toast('砍倒了一棵树','good');
    removeInteractable(it);
    nearestInteract=null;
  }
}
function gatherBush(it){
  if(it.data.gathered){ ui.toast('这丛浆果已经采光了，稍后再来'); return; }
  state.addItem('berry', it.data.yield||3);
  state.stats.stamina=Math.max(0,state.stats.stamina-3);
  it.data.gathered=true;
  it.label='已采光的浆果丛';
  // 隐藏浆果
  it.mesh.children.forEach(c=>{ if(c.material && c.material.color && c.material.color.getHex()===0xe23b5f) c.visible=false; });
  sfx.gather();
  ui.toast(`获得 浆果 ×${it.data.yield||3}`,'good');
  setTimeout(()=>{ if(it.mesh.parent){ it.data.gathered=false; it.label='采集浆果'; it.mesh.children.forEach(c=>{ if(c.material&&c.material.color&&c.material.color.getHex()===0xe23b5f)c.visible=true; }); } }, 50000);
}
function mineRock(it){
  const hasPick=state.hasItem('pickaxe');
  const stone=hasPick?2:1;
  state.addItem('stone',stone);
  state.stats.stamina=Math.max(0,state.stats.stamina-(hasPick?5:9));
  it.data.hp--;
  sfx.mine();
  ui.toast(`获得 石头 ×${stone}`,'good');
  if(it.data.hp<=0){ ui.toast('敲碎了一块石头','good'); removeInteractable(it); nearestInteract=null; }
}
function openChest(it){
  if(it.data.opened){ ui.toast('箱子是空的'); return; }
  it.data.opened=true; it.label='空箱子';
  for(const [id,n] of Object.entries(it.data.loot)){ state.addItem(id,n); ui.toast(`获得 ${ITEMS[id].name} ×${n}`,'gold'); }
  sfx.pickup();
}
function cook(it){
  if(!state.hasItem('meat_raw',1)){ ui.toast('需要生肉才能烹饪','bad'); return; }
  state.removeItem('meat_raw',1); state.addItem('meat_cooked',1);
  state.flags.cooked_meat=true;
  sfx.pickup();
  ui.toast('烤肉完成！获得 烤肉 ×1','good');
}
function sleep(it){
  state.stats.hp=Math.min(100,state.stats.hp+45);
  state.stats.stamina=100;
  // 推进到次日早晨
  if(state.time>0.4){ state.day++; state.time=0.25; if(state.day>=2) state.flags.survived_day2=true; }
  else { state.time=0.25; }
  sfx.sleep();
  ui.toast('美美睡了一觉，生命与体力恢复','good');
}
function drink(it){
  state.stats.thirst=Math.min(100,state.stats.thirst+35);
  state.addItem('water',1);
  sfx.eat();
  ui.toast('喝了口水，还装了一瓶','good');
}

// ---- 对话 ----
let curNpc=null, curNode=0;
function startDialogue(npc){
  curNpc=npc; curNode=0;
  // 对话也视为一种 panel 状态：paused=true + 退 pointer lock
  paused=true;
  document.exitPointerLock&&document.exitPointerLock();
  renderNode();
}
function renderNode(){
  const node=curNpc.def.dialogue[curNode];
  const choices=node.choices.map(ch=>{
    let label=ch.label;
    if(ch.need){ const can=Object.entries(ch.need).every(([id,n])=>state.hasItem(id,n)); if(!can) label+='（材料不足）'; }
    return {label};
  });
  ui.showDialogue(curNpc.def.name, node.text, choices, (i)=>choose(node.choices[i]));
}
function choose(ch){
  if(ch.need){ const can=Object.entries(ch.need).every(([id,n])=>state.hasItem(id,n)); if(!can){ ui.toast('材料不足，无法交易','bad'); renderNode(); return; } }
  if(ch.take){ for(const [id,n] of Object.entries(ch.take)) state.removeItem(id,n); }
  if(ch.give){ for(const [id,n] of Object.entries(ch.give)){ state.addItem(id,n); ui.toast(`获得 ${ITEMS[id].name} ×${n}`,'gold'); } }
  if(ch.flag){ state.flags[ch.flag]=true; }
  if(ch.next<0){
    ui.hideDialogue(); curNpc=null;
    paused=false;
    tryLock();
    return;
  }
  curNode=ch.next; renderNode();
}

// ---- 开始/重开 ----
function startGame(){
  started=true; paused=false;
  sfx.init();  // 必须在用户手势里初始化音频
  document.getElementById('start-screen').classList.add('hidden');
  ui.showHUD();
  tryLock();
  // 尝试读取上次进度
  if(state.load()){
    ui.toast(`欢迎回来，第 ${state.day} 天继续生存`,'gold');
  } else {
    ui.toast('你在绿野小镇醒来……先去找村长聊聊吧','gold');
  }
  _lastHp=state.stats.hp;
  ui._hotSig=''; ui.renderHotbar();
}
function respawn(){
  state.clearSave();      // 重新开始时清掉旧存档
  state.reset();
  player.pos.set(0,0,8); player.vel.set(0,0,0); player.yaw=Math.PI;
  ui.hideDeath(); ui.hideDialogue(); ui.closePanels();
  state.dead=false;
  ui.showHUD();
  paused=false;
  tryLock();
  ui.toast('重新开始：又是新的一天','gold');
}
document.getElementById('btn-start').addEventListener('click',startGame);
document.getElementById('btn-respawn').addEventListener('click',respawn);
document.getElementById('btn-help').addEventListener('click',()=>{
  ['WASD 移动 · Shift 奔跑 · 空格 跳跃','鼠标 视角 · V 切换视角','左键长按 交互（砍/采/开/睡/取水/攻击动物）','E 与 NPC 对话 · F 拾取 · G 丢弃','右键 喝水/吃东西（使用选中物品）','B 仓库（人物状态/拖拽物品） · J 任务 · 1-8 快捷栏 · Esc 暂停'].forEach((t,i)=>setTimeout(()=>ui.toast(t),i*650));
});
// pause 面板的"继续游戏"和所有 [data-close] 按钮：必须同步清 paused + 恢复 pointer lock
document.getElementById('btn-resume').addEventListener('click',closePanelAndResume);
document.querySelectorAll('#panel-layer [data-close]').forEach(b=>b.addEventListener('click',closePanelAndResume));

// 关闭页面前保存进度
window.addEventListener('beforeunload',()=>{ if(started && !state.dead) state.save(); });

// ---- 主循环 ----
const clock=new THREE.Clock();
let _lastDone=0, _lastSave=0;
function loop(){
  requestAnimationFrame(loop);
  let dt=Math.min(clock.getDelta(),0.05);
  if(canPlay()){
    // 输入映射
    input.f=keys['KeyW']; input.b=keys['KeyS']; input.l=keys['KeyA']; input.r=keys['KeyD'];
    input.jump=keys['Space']; input.sprint=keys['ShiftLeft']||keys['ShiftRight'];
    // 体力为 0 禁止奔跑
    if(state.stats.stamina<=0) input.sprint=false;
    player.update(dt, input);
    input.dx=0; input.dy=0;
    // 脚步声
    if(player.moving) sfx.step();

    // 昼夜
    world.update(state.time, player.pos, dt);
    // 环境音（夜间更响）
    {
      const dayLight=Math.max(0,Math.sin(state.time*Math.PI*2-Math.PI/2));
      sfx.setAmbient(Math.max(0,Math.min(1,(0.18-dayLight)/0.18)));
    }

    // 交互检测
    nearestInteract=findNearestInteract();
    // 按类型给交互提示卡显示不同按键
    let khint='E';
    if(nearestInteract){
      if(nearestInteract.type==='npc') khint='E';
      else if(nearestInteract.type==='dropped') khint='F';
      else if(isLongPressable(nearestInteract.type)) khint='LMB';
    }
    ui.setInteract(nearestInteract?nearestInteract.label:null, khint);

    // 左键长按触发（只触发一次；mouseup 后清除）
    if(leftPressing && !longPressTriggered && nearestInteract && isLongPressable(nearestInteract.type)){
      if(performance.now()-leftDownSince >= LONG_PRESS_MS){
        longPressTriggered=true;
        doInteractLongPress(nearestInteract);
      }
    }

    // 靠近篝火判定
    let nearFire=false;
    for(const it of world.interactables){
      if(it.type==='campfire'){
        if(Math.hypot(it.pos.x-player.pos.x, it.pos.z-player.pos.z)<9){ nearFire=true; break; }
      }
    }
    state.nearCampfire=nearFire;

    // 生存状态推进
    state.tick(dt, player, world, (reason)=>{
      document.exitPointerLock&&document.exitPointerLock();
      paused=true; // 死亡后也视为 paused（游戏停止推进）
      ui.hideHUD(); ui.showDeath(reason);
    });

    // 受伤闪烁 + 受伤音效
    if(_lastHp - state.stats.hp > 1) sfx.hurt();
    _lastHp=state.stats.hp;
    if(state.stats.hp<30){ if(Math.random()<0.02) ui.flashDamage(); }

    // 任务完成提示音
    const doneN=state.quests.filter(q=>q.status==='done').length;
    if(doneN>_lastDone){ if(doneN>0) sfx.quest(); }
    _lastDone=doneN;

    // 每 10 秒自动存档
    if(performance.now()-_lastSave>10000){ _lastSave=performance.now(); state.save(); }

    ui.update(dt);
  } else if(started && !state.dead){
    // 暂停/对话时也渲染当前帧（但死亡后停止 world.update，避免没必要的消耗）
    world.update(state.time, player.pos, dt);
  }
  renderer.render(scene,camera);
}
loop();
