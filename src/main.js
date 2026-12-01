import * as THREE from 'three';
import { CONFIG, ITEMS, HOTBAR } from './data.js';
import { World } from './world.js';
import { Player } from './player.js';
import { State } from './state.js';
import { UI } from './ui.js';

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

// ---- 输入 ----
const keys={};
const input={f:false,b:false,l:false,r:false,jump:false,sprint:false,dx:0,dy:0};
let started=false, paused=false, pointerLocked=false;

window.addEventListener('keydown',e=>{
  if(e.repeat) return;
  keys[e.code]=true;
  if(!started) return;
  if(state.dead) return;
  // 对话进行中只允许 Esc
  if(ui.isDialogueOpen()){ if(e.code==='Escape'){ ui.hideDialogue(); tryLock(); } return; }
  if(e.code==='Escape'){ togglePause(); return; }
  if(paused) return;
  if(e.code==='KeyV'){ const m=player.cycleMode(); ui.toast(`视角：${m==='third'?'第三人称':m==='first'?'第一人称':'上帝视角'}`,'gold'); }
  if(e.code==='KeyI'){ ui.openInventory(); document.exitPointerLock&&document.exitPointerLock(); return; }
  if(e.code==='KeyJ'){ ui.openQuests(); document.exitPointerLock&&document.exitPointerLock(); return; }
  if(e.code==='KeyE'||e.code==='KeyF'){ doInteract(); }
  if(e.code>='Digit1'&&e.code<='Digit8'){ const i=parseInt(e.code.slice(5))-1; ui.selectHot(i); tryUseSelected(); }
});
window.addEventListener('keyup',e=>{keys[e.code]=false;});

canvas.addEventListener('click',()=>{
  if(!started||state.dead) return;
  if(ui.isPanelOpen()||ui.isDialogueOpen()) return;
  tryLock();
});
document.addEventListener('pointerlockchange',()=>{
  pointerLocked=document.pointerLockElement===canvas;
  if(!pointerLocked && started && !state.dead && !ui.isPanelOpen() && !ui.isDialogueOpen()){
    // 自动暂停（用户按了 Esc）
    openPause();
  }
});
document.addEventListener('mousemove',e=>{
  if(!pointerLocked) return;
  input.dx+=e.movementX||0; input.dy+=e.movementY||0;
});

function tryLock(){ if(canvas.requestPointerLock) canvas.requestPointerLock(); }
function openPause(){ paused=true; ui.openPause(); }
function togglePause(){
  if(ui.isPanelOpen()){ ui.closePanels(); paused=false; tryLock(); }
  else { openPause(); document.exitPointerLock&&document.exitPointerLock(); }
}

// 尝试使用选中的快捷栏物品（按数字键时）
function tryUseSelected(){
  const id=state.selected; if(!id) return;
  const def=ITEMS[id];
  if(def && def.use && state.useItem(id)){
    ui.toast(`使用了 ${def.name}`,'good');
  }
}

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
  // 移除碰撞体
  world.colliders=world.colliders.filter(c=>!(Math.abs(c.minX+0.5 - (it.pos.x-0.5))<0.01 && Math.abs(c.minZ+0.5 - (it.pos.z-0.5))<0.01));
  // 简化：按位置匹配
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
  ui.toast(`获得 浆果 ×${it.data.yield||3}`,'good');
  setTimeout(()=>{ if(it.mesh.parent){ it.data.gathered=false; it.label='采集浆果'; it.mesh.children.forEach(c=>{ if(c.material&&c.material.color&&c.material.color.getHex()===0xe23b5f)c.visible=true; }); } }, 50000);
}
function mineRock(it){
  const hasPick=state.hasItem('pickaxe');
  const stone=hasPick?2:1;
  state.addItem('stone',stone);
  state.stats.stamina=Math.max(0,state.stats.stamina-(hasPick?5:9));
  it.data.hp--;
  ui.toast(`获得 石头 ×${stone}`,'good');
  if(it.data.hp<=0){ ui.toast('敲碎了一块石头','good'); removeInteractable(it); nearestInteract=null; }
}
function openChest(it){
  if(it.data.opened){ ui.toast('箱子是空的'); return; }
  it.data.opened=true; it.label='空箱子';
  for(const [id,n] of Object.entries(it.data.loot)){ state.addItem(id,n); ui.toast(`获得 ${ITEMS[id].name} ×${n}`,'gold'); }
}
function cook(it){
  if(!state.hasItem('meat_raw',1)){ ui.toast('需要生肉才能烹饪','bad'); return; }
  state.removeItem('meat_raw',1); state.addItem('meat_cooked',1);
  state.flags.cooked_meat=true;
  ui.toast('烤肉完成！获得 烤肉 ×1','good');
}
function sleep(it){
  state.stats.hp=Math.min(100,state.stats.hp+45);
  state.stats.stamina=100;
  // 推进到次日早晨
  if(state.time>0.4){ state.day++; state.time=0.25; if(state.day>=2) state.flags.survived_day2=true; }
  else { state.time=0.25; }
  ui.toast('美美睡了一觉，生命与体力恢复','good');
}
function drink(it){
  state.stats.thirst=Math.min(100,state.stats.thirst+35);
  state.addItem('water',1);
  ui.toast('喝了口水，还装了一瓶','good');
}

// ---- 对话 ----
let curNpc=null, curNode=0;
function startDialogue(npc){
  curNpc=npc; curNode=0;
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
  if(ch.next<0){ ui.hideDialogue(); curNpc=null; tryLock(); return; }
  curNode=ch.next; renderNode();
}

// ---- 开始/重开 ----
function startGame(){
  started=true; paused=false;
  document.getElementById('start-screen').classList.add('hidden');
  ui.showHUD();
  tryLock();
  ui.toast('你在绿野小镇醒来……先去找村长聊聊吧','gold');
}
function respawn(){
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
  ['WASD 移动 · Shift 奔跑 · 空格 跳跃','鼠标 视角 · V 切换视角','E 交互 · I 物品栏 · J 任务 · 1-8 快捷栏','Esc 暂停'].forEach((t,i)=>setTimeout(()=>ui.toast(t),i*600));
});

// ---- 主循环 ----
const clock=new THREE.Clock();
function loop(){
  requestAnimationFrame(loop);
  let dt=Math.min(clock.getDelta(),0.05);
  if(started && !paused && !state.dead && !ui.isDialogueOpen() && !ui.isPanelOpen()){
    // 输入映射
    input.f=keys['KeyW']; input.b=keys['KeyS']; input.l=keys['KeyA']; input.r=keys['KeyD'];
    input.jump=keys['Space']; input.sprint=keys['ShiftLeft']||keys['ShiftRight'];
    // 体力为 0 禁止奔跑
    if(state.stats.stamina<=0) input.sprint=false;
    player.update(dt, input);
    input.dx=0; input.dy=0;

    // 昼夜
    world.update(state.time, player.pos);

    // 交互检测
    nearestInteract=findNearestInteract();
    ui.setInteract(nearestInteract?nearestInteract.label:null);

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
      ui.hideHUD(); ui.showDeath(reason);
    });

    // 受伤闪烁
    if(state.stats.hp<30){ if(Math.random()<0.02) ui.flashDamage(); }

    ui.update(dt);
  } else if(started){
    // 暂停/对话时也渲染当前帧（不推进逻辑）
    world.update(state.time, player.pos);
  }
  renderer.render(scene,camera);
}
loop();
