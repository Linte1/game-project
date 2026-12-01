// 游戏静态数据：物品、任务、NPC、配置
export const CONFIG = {
  worldSize: 200,          // 世界半边长 (X/Z 各 ±200)
  gravity: 22,
  playerSpeed: 7,
  sprintMul: 1.7,
  jumpSpeed: 8,
  playerRadius: 0.5,
  interactRange: 3.2,
  dayLengthSec: 600,       // 一昼夜 = 600 秒（10 分钟，节奏更舒缓）
  startHour: 8,
};

// 物品定义
export const ITEMS = {
  wood:        { id:'wood',        name:'木头',   icon:'🪵', stack:99, desc:'基础建材，可用于制作与交易。' },
  stone:       { id:'stone',       name:'石头',   icon:'🪨', stack:99, desc:'坚硬的材料。' },
  fiber:       { id:'fiber',       name:'纤维',   icon:'🌿', stack:99, desc:'植物纤维，可制作绳索。' },
  berry:       { id:'berry',       name:'浆果',   icon:'🍓', stack:99, desc:'酸甜的野果。食用可恢复饥饿。', use:{hunger:18} },
  mushroom:    { id:'mushroom',    name:'蘑菇',   icon:'🍄', stack:99, desc:'林间蘑菇，可食用。', use:{hunger:14} },
  meat_raw:    { id:'meat_raw',    name:'生肉',   icon:'🥩', stack:99, desc:'生肉，直接吃可能闹肚子。建议烹饪。', use:{hunger:12,hp:-6} },
  meat_cooked: { id:'meat_cooked', name:'烤肉',   icon:'🍖', stack:99, desc:'香喷喷的烤肉，恢复大量饥饿。', use:{hunger:42,hp:4} },
  water:       { id:'water',       name:'清水',   icon:'💧', stack:99, desc:'一瓶清水，饮用恢复口渴。', use:{thirst:35} },
  bandage:     { id:'bandage',     name:'绷带',   icon:'🩹', stack:99, desc:'包扎伤口，恢复生命。', use:{hp:35} },
  axe:         { id:'axe',         name:'斧头',   icon:'🪓', stack:1,  desc:'砍伐树木更高效。装备后砍树额外产出。', tool:'chop' },
  pickaxe:     { id:'pickaxe',     name:'镐',     icon:'⛏️', stack:1,  desc:'开采石头更高效。', tool:'mine' },
  coin:        { id:'coin',        name:'金币',   icon:'🪙', stack:99, desc:'通用货币。' },
};

// 快捷栏默认物品顺序（null = 空槽；没有该物品的槽位会显示为空白）
export const HOTBAR = ['wood','stone','fiber','berry','water','meat_cooked','axe','bandage'];

// 制作配方（在物品栏面板的"制作"区使用）
export const RECIPES = [
  { id:'r_axe',     name:'斧头', icon:'🪓', need:{wood:3,stone:2}, out:{axe:1},     desc:'砍树效率翻倍' },
  { id:'r_pickaxe', name:'镐',   icon:'⛏️', need:{wood:2,stone:3}, out:{pickaxe:1}, desc:'采石效率翻倍' },
  { id:'r_bandage', name:'绷带', icon:'🩹', need:{fiber:2,berry:1}, out:{bandage:1}, desc:'包扎伤口，恢复生命' },
];

// 任务定义
export const QUESTS = [
  {
    id:'q_wood', name:'伐木新手', desc:'收集 5 个木头，熟悉这片土地。',
    goal:{type:'item', item:'wood', count:5},
    reward:{items:{berry:3}}, hint:'找一棵树，靠近后【左键长按】砍伐。'
  },
  {
    id:'q_berry', name:'采集者', desc:'采集 3 个浆果充饥。',
    goal:{type:'item', item:'berry', count:3},
    reward:{items:{water:2}}, hint:'灌木丛里能找到浆果，靠近后【左键长按】采集。'
  },
  {
    id:'q_elder', name:'拜访村长', desc:'去镇子中央找村长聊聊。',
    goal:{type:'flag', flag:'talked_elder'},
    reward:{items:{axe:1}}, hint:'村长站在镇子最大的木屋前，靠近后按 E 对话。'
  },
  {
    id:'q_cook', name:'生火做饭', desc:'在篝火上把生肉烤熟（消耗 1 生肉）。',
    goal:{type:'flag', flag:'cooked_meat'},
    reward:{items:{bandage:2}}, hint:'生肉可从猎人处获得或打猎；靠近篝火【左键长按】烹饪。'
  },
  {
    id:'q_survive', name:'活下去', desc:'存活到第 2 天早晨。',
    goal:{type:'flag', flag:'survived_day2'},
    reward:{items:{coin:5}}, hint:'按时吃饭喝水，在床边睡觉可休整。'
  },
  {
    id:'q_stone', name:'采石工', desc:'开采 5 块石头。',
    goal:{type:'item', item:'stone', count:5},
    reward:{items:{coin:3}}, hint:'找到灰白色的岩石，靠近后【左键长按】开采。'
  },
  {
    id:'q_hunt', name:'猎手入门', desc:'从野兔或鹿身上获得 2 块生肉。',
    goal:{type:'item', item:'meat_raw', count:2},
    reward:{items:{bandage:1}}, hint:'靠近野兔/鹿【左键长按】攻击，击杀后按 F 拾取生肉。'
  },
  {
    id:'q_craft', name:'工欲善其事', desc:'制作一件工具（斧头 / 镐 / 绷带）。',
    goal:{type:'flag', flag:'crafted_any'},
    reward:{items:{coin:5}}, hint:'按 I 打开物品栏，在下方「制作」区合成。'
  },
];

// NPC 定义
export const NPCS = [
  {
    id:'elder', name:'村长 · 老伯', icon:'👴', color:0x8b5a2b,
    pos:[0, 0, 6],
    dialogue:[
      { text:'哦，新来的旅人啊……这片土地不算友善，但也不算绝情。', choices:[
        { label:'这里是哪里？', next:1 },
        { label:'我该怎么活下去？', next:2 },
        { label:'（离开）', next:-1 },
      ]},
      { text:'我们叫它「绿野」。东边是林子，西边有湖，南边是镇子。想活下去，就别让自己饿着渴着。', choices:[
        { label:'谢谢您。', next:-1, flag:'talked_elder' },
      ]},
      { text:'砍树、采果、喝水——这些是基本。镇口有篝火和箱子，林子里有浆果丛。要是病了，做个绷带。', choices:[
        { label:'明白了，这把斧头送我？', next:3 },
        { label:'谢谢忠告。', next:-1, flag:'talked_elder' },
      ]},
      { text:'拿去罢，年轻人。用它砍树更快些。', choices:[
        { label:'接过斧头（获得斧头 x1）', next:-1, flag:'talked_elder', give:{axe:1} },
      ]},
    ],
  },
  {
    id:'hunter', name:'猎人 · 阿烈', icon:'🏹', color:0x4a5d23,
    pos:[-12, 0, -8],
    dialogue:[
      { text:'哟，看你面生。林子里最近野兔不少，要尝尝鲜不？', choices:[
        { label:'给我点生肉？', next:1 },
        { label:'这附近危险吗？', next:2 },
        { label:'（离开）', next:-1 },
      ]},
      { text:'喏，拿两块去。记得到篝火上烤熟了再吃，不然拉你三天肚子。', choices:[
        { label:'谢谢（获得生肉 x2）', next:-1, give:{meat_raw:2} },
      ]},
      { text:'白天还行。夜里冷，视野差，找点东西吃了赶紧睡。湖边偶尔有狼嚎——不过你不去惹它们，它们也懒得理你。', choices:[
        { label:'记下了。', next:-1 },
      ]},
    ],
  },
  {
    id:'merchant', name:'商人 · 金婶', icon:'🧑‍🦱', color:0x7c3aed,
    pos:[10, 0, 4],
    dialogue:[
      { text:'瞧一瞧看一看～清水、绷带、烤肠，童叟无欺！', choices:[
        { label:'用 3 木头换 1 瓶水', next:1, need:{wood:3}, give:{water:1}, take:{wood:3} },
        { label:'用 5 木头换 1 绷带', next:2, need:{wood:5}, give:{bandage:1}, take:{wood:5} },
        { label:'（离开）', next:-1 },
      ]},
      { text:'成交！', choices:[{ label:'好的', next:-1 }] },
      { text:'成交！下次再来啊～', choices:[{ label:'好的', next:-1 }] },
    ],
  },
];
