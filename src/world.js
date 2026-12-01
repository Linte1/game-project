import * as THREE from 'three';
import { CONFIG, NPCS } from './data.js';

// 简易种子随机
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};}

function hash2(x,z,s){let n=Math.sin(x*127.1+z*311.7+s)*43758.5453;return n-Math.floor(n);}

export class World {
  constructor(scene){
    this.scene=scene;
    this.colliders=[];       // {minX,maxX,minZ,maxZ}
    this.interactables=[];   // {mesh,type,label,pos,data}
    this.npcs=[];            // {def,mesh,pos}
    this.lamps=[];           // night lights
    this.fireMeshes=[];      // flames for flicker
    this.solidMeshes=[];     // 用于相机遮挡检测
    this.timeOfDay=0;        // 0..1
    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildLake();
    this.buildTown();
    this.buildNature();
    this.buildLamps();
  }

  buildSky(){
    this.scene.fog=new THREE.Fog(0x9ec5e8, 60, 260);
    this.scene.background=new THREE.Color(0x9ec5e8);
  }

  buildLights(){
    this.hemi=new THREE.HemisphereLight(0xbfd4ff, 0x4a5a3a, 0.55);
    this.scene.add(this.hemi);
    this.sun=new THREE.DirectionalLight(0xfff2d6, 2.0);
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048);
    const s=70;
    this.sun.shadow.camera.left=-s;this.sun.shadow.camera.right=s;
    this.sun.shadow.camera.top=s;this.sun.shadow.camera.bottom=-s;
    this.sun.shadow.camera.near=1;this.sun.shadow.camera.far=300;
    this.sun.shadow.bias=-0.0004;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  // 生成草地纹理（带土路、树影斑、湖边）
  buildGround(){
    const c=document.createElement('canvas');c.width=c.height=1024;
    const ctx=c.getContext('2d');
    // 底色草地渐变
    const g=ctx.createLinearGradient(0,0,1024,1024);
    g.addColorStop(0,'#5a8c3a');g.addColorStop(1,'#3f6e2a');
    ctx.fillStyle=g;ctx.fillRect(0,0,1024,1024);
    // 噪点草丛
    const rng=mulberry32(42);
    for(let i=0;i<14000;i++){
      const x=rng()*1024,z=rng()*1024;
      const v=rng();
      ctx.fillStyle=v>.5?'rgba(120,170,80,.25)':'rgba(40,70,30,.25)';
      ctx.fillRect(x,z,2,2);
    }
    // 土路十字
    ctx.strokeStyle='rgba(170,140,90,.85)';ctx.lineWidth=46;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(0,512);ctx.lineTo(1024,512);ctx.moveTo(512,0);ctx.lineTo(512,1024);ctx.stroke();
    ctx.strokeStyle='rgba(150,120,75,.7)';ctx.lineWidth=30;
    ctx.beginPath();ctx.moveTo(0,512);ctx.lineTo(1024,512);ctx.moveTo(512,0);ctx.lineTo(512,1024);ctx.stroke();
    // 湖（西边）
    ctx.beginPath();ctx.ellipse(230,760,150,110,0,0,Math.PI*2);
    ctx.fillStyle='#3a7bd5';ctx.fill();
    ctx.beginPath();ctx.ellipse(230,760,130,92,0,0,Math.PI*2);
    ctx.fillStyle='#4d92e8';ctx.fill();
    // 镇子地坪（中心稍暗的空地）
    ctx.fillStyle='rgba(140,115,80,.35)';
    ctx.fillRect(512-70,512-70,140,140);

    const tex=new THREE.CanvasTexture(c);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    const W=CONFIG.worldSize*2;
    tex.repeat.set(4,4);
    tex.anisotropy=4;
    const geo=new THREE.PlaneGeometry(W,W,1,1);
    const mat=new THREE.MeshStandardMaterial({map:tex, roughness:1, metalness:0});
    const ground=new THREE.Mesh(geo,mat);
    ground.rotation.x=-Math.PI/2;
    ground.receiveShadow=true;
    this.scene.add(ground);
    this.ground=ground;
  }

  buildLake(){
    // 湖西南方 (对应纹理左下偏西) ，物理高度 -0.3
    const lake=new THREE.Mesh(
      new THREE.CircleGeometry(28,40),
      new THREE.MeshStandardMaterial({color:0x3f86d8,transparent:true,opacity:.85,roughness:.2,metalness:.3})
    );
    lake.rotation.x=-Math.PI/2;
    lake.position.set(-110,-0.25,70);
    lake.receiveShadow=true;
    this.scene.add(lake);
    this.lake={x:-110,z:70,r:30};
  }

  addCollider(x,z,w,d){
    this.colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
  }

  makeTree(x,z){
    const g=new THREE.Group();
    const h=3+Math.random()*2.5;
    const trunk=new THREE.Mesh(
      new THREE.CylinderGeometry(0.28,0.4,h,7),
      new THREE.MeshStandardMaterial({color:0x6b4423,roughness:1})
    );
    trunk.position.y=h/2;trunk.castShadow=true;g.add(trunk);
    const leafMat=new THREE.MeshStandardMaterial({color:0x2f7d32,roughness:1});
    const c1=new THREE.Mesh(new THREE.ConeGeometry(2.2,3,8),leafMat);c1.position.y=h+0.6;c1.castShadow=true;g.add(c1);
    const c2=new THREE.Mesh(new THREE.ConeGeometry(1.7,2.4,8),leafMat);c2.position.y=h+2.0;c2.castShadow=true;g.add(c2);
    g.position.set(x,0,z);
    const s=0.8+Math.random()*0.6;g.scale.setScalar(s);
    this.scene.add(g);
    this.solidMeshes.push(g);
    this.addCollider(x,z,1.0,1.0);
    this.interactables.push({mesh:g,type:'tree',label:'砍伐树木',pos:new THREE.Vector3(x,0,z),data:{hp:3}});
  }

  makeBush(x,z){
    const g=new THREE.Group();
    const m=new THREE.MeshStandardMaterial({color:0x3a8a3a,roughness:1});
    for(let i=0;i<3;i++){
      const b=new THREE.Mesh(new THREE.IcosahedronGeometry(0.7,0),m);
      b.position.set((Math.random()-.5)*1.2,0.5+Math.random()*.3,(Math.random()-.5)*1.2);
      b.castShadow=true;g.add(b);
    }
    // 浆果点缀
    const berryMat=new THREE.MeshStandardMaterial({color:0xe23b5f,emissive:0x551122});
    for(let i=0;i<5;i++){
      const b=new THREE.Mesh(new THREE.SphereGeometry(0.12,6,6),berryMat);
      b.position.set((Math.random()-.5)*1.4,0.6+Math.random()*.5,(Math.random()-.5)*1.4);
      g.add(b);
    }
    g.position.set(x,0,z);
    this.scene.add(g);
    this.interactables.push({mesh:g,type:'bush',label:'采集浆果',pos:new THREE.Vector3(x,0,z),data:{yield:3}});
  }

  makeRock(x,z){
    const g=new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9+Math.random()*0.8,0),
      new THREE.MeshStandardMaterial({color:0x8a8a8a,roughness:1})
    );
    g.position.set(x,0.5,z);
    g.rotation.set(Math.random(),Math.random(),Math.random());
    g.castShadow=true;g.receiveShadow=true;
    this.scene.add(g);
    this.solidMeshes.push(g);
    this.addCollider(x,z,1.6,1.6);
    this.interactables.push({mesh:g,type:'rock',label:'开采石头',pos:new THREE.Vector3(x,0,z),data:{hp:2}});
  }

  makeHouse(x,z,w=8,d=7,h=4,rotY=0,color=0xc9a876){
    const g=new THREE.Group();
    const wall=new THREE.Mesh(
      new THREE.BoxGeometry(w,h,d),
      new THREE.MeshStandardMaterial({color,roughness:1})
    );
    wall.position.y=h/2;wall.castShadow=true;wall.receiveShadow=true;g.add(wall);
    // 屋顶
    const roofH=2.2;
    const roof=new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w,d)*0.78, roofH, 4),
      new THREE.MeshStandardMaterial({color:0x7a3b2e,roughness:1})
    );
    roof.position.y=h+roofH/2;roof.rotation.y=Math.PI/4;roof.castShadow=true;g.add(roof);
    // 门
    const door=new THREE.Mesh(new THREE.BoxGeometry(1.2,2.2,0.2),new THREE.MeshStandardMaterial({color:0x4a2c18}));
    door.position.set(0,1.1,d/2+0.05);g.add(door);
    // 窗
    const winMat=new THREE.MeshStandardMaterial({color:0xffe9a8,emissive:0x3a2c10,emissiveIntensity:.4});
    const win1=new THREE.Mesh(new THREE.BoxGeometry(1,1,0.15),winMat);win1.position.set(w/2+0.05,h/2,0);g.add(win1);
    g.position.set(x,0,z);g.rotation.y=rotY;
    this.scene.add(g);
    this.solidMeshes.push(g);
    // 碰撞（不考虑旋转，用包围盒近似）
    this.addCollider(x,z,w+0.5,d+0.5);
    return g;
  }

  buildTown(){
    // 中心广场地坪已在纹理里。放几栋房子围绕中心
    this.makeHouse(-16, -14, 9, 7, 4.2, 0, 0xd4b483);
    this.makeHouse( 16, -14, 9, 7, 4.2, 0, 0xc9a876);
    this.makeHouse(-18,  16, 8, 8, 4.6, Math.PI/2, 0xbfa06a);
    this.makeHouse( 18,  16, 8, 8, 4.6, -Math.PI/2, 0xc2a474);
    this.makeHouse( 0,  -28, 10, 8, 5, 0, 0xb89968); // 村长大屋

    // 篝火（镇口）
    this.makeCampfire(6, -2);
    // 箱子（篝火旁）
    this.makeChest(9, -1);
    // 床（某屋旁 / 营地）
    this.makeBed(-8, 4);

    // 湖边饮水点（放置一个可见的木桶作标记）
    const bucket=new THREE.Mesh(
      new THREE.CylinderGeometry(0.5,0.6,0.8,12),
      new THREE.MeshStandardMaterial({color:0x7a5230,roughness:1})
    );
    bucket.position.set(-86,0.4,70);bucket.castShadow=true;
    this.scene.add(bucket);
    this.interactables.push({mesh:bucket,type:'drink',label:'取水饮用',pos:new THREE.Vector3(-86,0,70),data:{}});

    // NPC
    for(const def of NPCS){
      const mesh=this.makeNPC(def);
      mesh.position.set(def.pos[0],0,def.pos[2]);
      this.scene.add(mesh);
      const npc={def,mesh,pos:new THREE.Vector3(def.pos[0],0,def.pos[2])};
      this.npcs.push(npc);
      this.interactables.push({mesh,type:'npc',label:`与 ${def.name.split(' ')[0]} 对话`,pos:npc.pos,data:{npc}});
    }
  }

  makeNPC(def){
    const g=new THREE.Group();
    const body=new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4,0.9,4,8),
      new THREE.MeshStandardMaterial({color:def.color,roughness:1})
    );
    body.position.y=1.1;body.castShadow=true;g.add(body);
    const head=new THREE.Mesh(
      new THREE.SphereGeometry(0.35,16,16),
      new THREE.MeshStandardMaterial({color:0xe8b98a,roughness:1})
    );
    head.position.y=2.0;head.castShadow=true;g.add(head);
    // 名牌
    return g;
  }

  makeCampfire(x,z){
    const g=new THREE.Group();
    const stoneRing=new THREE.Mesh(
      new THREE.TorusGeometry(0.9,0.18,6,16),
      new THREE.MeshStandardMaterial({color:0x666,roughness:1})
    );
    stoneRing.rotation.x=Math.PI/2;stoneRing.position.y=0.1;g.add(stoneRing);
    const logMat=new THREE.MeshStandardMaterial({color:0x5a3a1c});
    for(let i=0;i<4;i++){
      const log=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.1,1.2,6),logMat);
      log.rotation.z=Math.PI/2;log.rotation.y=i*Math.PI/4;log.position.y=0.25;log.castShadow=true;g.add(log);
    }
    // 火焰
    const flame=new THREE.Mesh(
      new THREE.ConeGeometry(0.4,1.0,8),
      new THREE.MeshBasicMaterial({color:0xff7a18,transparent:true,opacity:.9})
    );
    flame.position.y=0.8;g.add(flame);
    this.fireMeshes.push(flame);
    const glow=new THREE.PointLight(0xff7a18,1.6,18,2);
    glow.position.y=1.2;g.add(glow);
    g.position.set(x,0,z);
    this.scene.add(g);
    this.interactables.push({mesh:g,type:'campfire',label:'在篝火烹饪',pos:new THREE.Vector3(x,0,z),data:{}});
  }

  makeChest(x,z){
    const g=new THREE.Group();
    const base=new THREE.Mesh(new THREE.BoxGeometry(1.2,0.8,0.8),new THREE.MeshStandardMaterial({color:0x8b5a2b}));
    base.position.y=0.4;base.castShadow=true;g.add(base);
    const lid=new THREE.Mesh(new THREE.BoxGeometry(1.2,0.3,0.8),new THREE.MeshStandardMaterial({color:0x6b4423}));
    lid.position.y=0.95;g.add(lid);
    const lock=new THREE.Mesh(new THREE.BoxGeometry(0.2,0.2,0.1),new THREE.MeshStandardMaterial({color:0xd4a017,metalness:.8,roughness:.3}));
    lock.position.set(0,0.8,0.45);g.add(lock);
    g.position.set(x,0,z);
    this.scene.add(g);
    this.interactables.push({mesh:g,type:'chest',label:'打开箱子',pos:new THREE.Vector3(x,0,z),data:{opened:false,loot:{wood:3,water:1,bandage:1}}});
  }

  makeBed(x,z){
    const g=new THREE.Group();
    const frame=new THREE.Mesh(new THREE.BoxGeometry(1.6,0.3,2.2),new THREE.MeshStandardMaterial({color:0x6b4423}));
    frame.position.y=0.25;frame.castShadow=true;g.add(frame);
    const mattress=new THREE.Mesh(new THREE.BoxGeometry(1.5,0.3,2.1),new THREE.MeshStandardMaterial({color:0xd96b6b}));
    mattress.position.y=0.55;g.add(mattress);
    const pillow=new THREE.Mesh(new THREE.BoxGeometry(1.2,0.2,0.5),new THREE.MeshStandardMaterial({color:0xf5f5f5}));
    pillow.position.set(0,0.75,-0.7);g.add(pillow);
    g.position.set(x,0,z);
    this.scene.add(g);
    this.interactables.push({mesh:g,type:'bed',label:'睡觉（休整到早晨）',pos:new THREE.Vector3(x,0,z),data:{}});
  }

  buildNature(){
    const W=CONFIG.worldSize;
    const rng=mulberry32(7);
    // 树木：避开镇子(中心±30)和湖
    let placed=0, tries=0;
    while(placed<90 && tries<2000){
      tries++;
      const x=(rng()*2-1)*(W-10);
      const z=(rng()*2-1)*(W-10);
      if(Math.abs(x)<32 && Math.abs(z)<32) continue;
      const dx=x-this.lake.x, dz=z-this.lake.z;
      if(dx*dx+dz*dz<(this.lake.r+10)**2) continue;
      // 稀疏度：远处更密
      this.makeTree(x,z);placed++;
    }
    // 浆果丛（林缘，若干）
    let pb=0,tr=0;
    while(pb<22 && tr<1500){
      tr++;
      const x=(rng()*2-1)*(W-20), z=(rng()*2-1)*(W-20);
      if(Math.abs(x)<28&&Math.abs(z)<28) continue;
      const dx=x-this.lake.x,dz=z-this.lake.z;
      if(dx*dx+dz*dz<(this.lake.r+6)**2) continue;
      this.makeBush(x,z);pb++;
    }
    // 石头
    let ps=0;tr=0;
    while(ps<28 && tr<1500){
      tr++;
      const x=(rng()*2-1)*(W-20), z=(rng()*2-1)*(W-20);
      if(Math.abs(x)<26&&Math.abs(z)<26) continue;
      this.makeRock(x,z);ps++;
    }
  }

  buildLamps(){
    const pts=[[-14,-14],[14,-14],[-14,14],[14,14],[0,-22],[-22,0],[22,0]];
    for(const [x,z] of pts){
      const pole=new THREE.Mesh(
        new THREE.CylinderGeometry(0.08,0.1,4,6),
        new THREE.MeshStandardMaterial({color:0x333})
      );
      pole.position.set(x,2,z);pole.castShadow=true;this.scene.add(pole);
      const bulb=new THREE.Mesh(
        new THREE.SphereGeometry(0.22,10,10),
        new THREE.MeshStandardMaterial({color:0xffd27a,emissive:0xffaa33,emissiveIntensity:0})
      );
      bulb.position.set(x,4.1,z);this.scene.add(bulb);
      const light=new THREE.PointLight(0xffc266,0,16,2);light.position.set(x,4.1,z);
      this.scene.add(light);
      this.lamps.push({bulb,light});
    }
  }

  // t in [0,1)，0=午夜0点，0.25=日出6点，0.5=正午12点，0.75=日落18点
  update(timeOfDay, playerPos){
    this.timeOfDay=timeOfDay;
    const ang=timeOfDay*Math.PI*2 - Math.PI/2; // 0时太阳在下方
    const sunX=Math.cos(ang)*120, sunY=Math.sin(ang)*120;
    this.sun.position.set((playerPos?.x||0)+sunX, Math.max(sunY,-30), (playerPos?.z||0)+80);
    this.sun.target.position.set(playerPos?.x||0,0,playerPos?.z||0);
    this.sun.target.updateMatrixWorld();

    const day=Math.max(0, Math.sin(ang)); // 0..1 白天强度
    this.sun.intensity=0.15+day*2.0;
    this.hemi.intensity=0.15+day*0.55;

    // 天空颜色
    let sky;
    if(day>0.6){ sky=new THREE.Color(0x9ec5e8); }
    else if(day>0.15){ sky=new THREE.Color(0xf2a65a); } // 日出日落橙
    else { sky=new THREE.Color(0x0d1430); } // 夜
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.sun.color.copy(day>0.15?new THREE.Color(0xfff2d6):new THREE.Color(0x6688cc));

    // 夜晚灯光
    const night=day<0.12?1:0;
    for(const L of this.lamps){
      L.light.intensity=night*1.4;
      L.bulb.material.emissiveIntensity=night*1.6;
    }
    // 火焰闪烁
    for(const f of this.fireMeshes){
      const s=0.8+Math.sin(performance.now()*0.012+f.position.x)*0.2;
      f.scale.set(s, 1+Math.random()*0.15, s);
    }
  }

  // 返回当前地点名（用于 HUD）
  locationName(p){
    const dx=p.x-this.lake.x, dz=p.z-this.lake.z;
    if(dx*dx+dz*dz<(this.lake.r+8)**2) return '湖畔';
    if(Math.abs(p.x)<30 && Math.abs(p.z)<30) return '绿野小镇';
    if(p.z<-40) return '南方荒野';
    if(p.z>40) return '北方林地';
    if(p.x>40) return '东方树林';
    if(p.x<-40) return '西方原野';
    return '郊外';
  }
}
