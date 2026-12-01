import * as THREE from 'three';
import { CONFIG } from './data.js';

export class Player {
  constructor(scene, camera, world){
    this.scene=scene;this.camera=camera;this.world=world;
    this.pos=new THREE.Vector3(0,0,8);      // 出生在镇口附近
    this.vel=new THREE.Vector3();
    this.yaw=Math.PI;                         // 朝向 -Z 望向镇子中心
    this.pitch=0.25;
    this.onGround=true;
    this.mode='third';                        // third / first / god
    this.eyeHeight=1.7;
    this.speed=CONFIG.playerSpeed;
    this.moving=false;
    this.sprinting=false;
    this.raycaster=new THREE.Raycaster();
    this._camTmp=new THREE.Vector3();
    this._fwd=new THREE.Vector3();
    this._right=new THREE.Vector3();
    this.buildMesh();
    scene.add(this.group);
  }

  buildMesh(){
    const g=new THREE.Group();
    const skin=new THREE.MeshStandardMaterial({color:0xe8b98a,roughness:1});
    const shirt=new THREE.MeshStandardMaterial({color:0x2563eb,roughness:1});
    const pants=new THREE.MeshStandardMaterial({color:0x1f2937,roughness:1});
    // 身体
    const body=new THREE.Mesh(new THREE.CapsuleGeometry(0.35,0.7,4,8),shirt);
    body.position.y=1.15;body.castShadow=true;g.add(body);this.body=body;
    // 头
    const head=new THREE.Mesh(new THREE.SphereGeometry(0.32,16,16),skin);
    head.position.y=2.0;head.castShadow=true;g.add(head);this.head=head;
    // 手臂
    const armGeo=new THREE.CapsuleGeometry(0.12,0.5,3,6);
    this.armL=new THREE.Mesh(armGeo,shirt);this.armL.position.set(-0.45,1.25,0);this.armL.castShadow=true;g.add(this.armL);
    this.armR=new THREE.Mesh(armGeo,shirt);this.armR.position.set(0.45,1.25,0);this.armR.castShadow=true;g.add(this.armR);
    // 腿
    const legGeo=new THREE.CapsuleGeometry(0.15,0.55,3,6);
    this.legL=new THREE.Mesh(legGeo,pants);this.legL.position.set(-0.18,0.55,0);this.legL.castShadow=true;g.add(this.legL);
    this.legR=new THREE.Mesh(legGeo,pants);this.legR.position.set(0.18,0.55,0);this.legR.castShadow=true;g.add(this.legR);
    // 帽子：红帽顶 + 帽檐
    const hatMat=new THREE.MeshStandardMaterial({color:0xdc2626,roughness:.9});
    const hatTop=new THREE.Mesh(new THREE.SphereGeometry(0.28,12,12),hatMat);
    hatTop.position.y=2.35;hatTop.scale.y=0.85;hatTop.castShadow=true;g.add(hatTop);
    const hatRim=new THREE.Mesh(new THREE.TorusGeometry(0.36,0.045,6,16),hatMat);
    hatRim.rotation.x=Math.PI/2;hatRim.position.y=2.22;hatRim.castShadow=true;g.add(hatRim);
    // 背包（身体背后的小箱子）
    const pack=new THREE.Mesh(new THREE.BoxGeometry(0.45,0.55,0.32),new THREE.MeshStandardMaterial({color:0x7a5230,roughness:1}));
    pack.position.set(0,1.15,-0.5);pack.castShadow=true;g.add(pack);
    g.position.copy(this.pos);
    this.group=g;
  }

  cycleMode(){
    this.mode=this.mode==='third'?'first':this.mode==='first'?'god':'third';
    return this.mode;
  }

  // input: {f,b,l,r,jump,sprint, dx, dy}  dt
  update(dt, input){
    // 视角转动
    const sens=0.0022;
    this.yaw-=input.dx*sens;
    this.pitch-=input.dy*sens;
    if(this.mode==='god'){ this.pitch=Math.max(0.95,Math.min(1.4,this.pitch)); }
    else { this.pitch=Math.max(-1.15,Math.min(1.15,this.pitch)); }

    // 移动方向（相对 yaw）
    const fwd=this._fwd.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw));
    const right=this._right.set(Math.cos(this.yaw),0,-Math.sin(this.yaw));
    const move=new THREE.Vector3();
    if(input.f) move.add(fwd);
    if(input.b) move.sub(fwd);
    if(input.r) move.add(right);
    if(input.l) move.sub(right);
    const hasInput=move.lengthSq()>0;
    if(hasInput) move.normalize();

    this.sprinting=!!input.sprint && input.f;
    let sp=this.speed*(this.sprinting?CONFIG.sprintMul:1);
    if(!this.onGround) sp*=0.6;

    this.moving=hasInput;
    if(hasInput){
      this.pos.x+=move.x*sp*dt;
      this.pos.z+=move.z*sp*dt;
      this.resolveCollision();
    }
    // 边界
    const B=CONFIG.worldSize-2;
    this.pos.x=Math.max(-B,Math.min(B,this.pos.x));
    this.pos.z=Math.max(-B,Math.min(B,this.pos.z));

    // 跳跃 / 重力
    if(input.jump && this.onGround){ this.vel.y=CONFIG.jumpSpeed; this.onGround=false; }
    this.vel.y-=CONFIG.gravity*dt;
    this.pos.y+=this.vel.y*dt;
    if(this.pos.y<=0){ this.pos.y=0; this.vel.y=0; this.onGround=true; }

    this.group.position.copy(this.pos);
    // 角色朝向：第三人称/上帝视角朝移动方向，第一人称朝 yaw
    if(this.mode==='first'){
      this.group.rotation.y=this.yaw;
    } else if(hasInput){
      const targetYaw=Math.atan2(move.x, move.z);
      // 平滑转向
      let d=targetYaw-this.group.rotation.y;
      while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;
      this.group.rotation.y+=d*Math.min(1,dt*12);
    }

    // 走路动画
    const t=performance.now()*0.01;
    const swing=this.moving?Math.sin(t*(this.sprinting?16:10))*0.6:0;
    this.legL.rotation.x=swing;this.legR.rotation.x=-swing;
    this.armL.rotation.x=-swing*0.8;this.armR.rotation.x=swing*0.8;
    this.group.visible = this.mode!=='first';

    this.updateCamera(dt);
  }

  resolveCollision(){
    const r=CONFIG.playerRadius;
    for(const c of this.world.colliders){
      // 圆 vs AABB
      const cx=Math.max(c.minX,Math.min(this.pos.x,c.maxX));
      const cz=Math.max(c.minZ,Math.min(this.pos.z,c.maxZ));
      const dx=this.pos.x-cx, dz=this.pos.z-cz;
      const d2=dx*dx+dz*dz;
      if(d2<r*r && d2>0.0001){
        const d=Math.sqrt(d2);
        const push=(r-d)/d;
        this.pos.x+=dx*push; this.pos.z+=dz*push;
      } else if(d2<=0.0001){
        // 圆心在盒内：沿最近边推出
        const left=Math.abs(this.pos.x-c.minX), right=Math.abs(c.maxX-this.pos.x);
        const top=Math.abs(this.pos.z-c.minZ), bot=Math.abs(c.maxZ-this.pos.z);
        const m=Math.min(left,right,top,bot);
        if(m===left)this.pos.x=c.minX-r;else if(m===right)this.pos.x=c.maxX+r;
        else if(m===top)this.pos.z=c.minZ-r;else this.pos.z=c.maxZ+r;
      }
    }
  }

  updateCamera(dt){
    const target=new THREE.Vector3(this.pos.x,this.pos.y+this.eyeHeight,this.pos.z);
    let dist, pitch;
    if(this.mode==='third'){ dist=6.5; pitch=0.35; }
    else if(this.mode==='first'){ dist=0; pitch=this.pitch; }
    else { dist=44; pitch=1.25; }

    if(this.mode==='first'){
      this.camera.position.copy(target);
      const look=new THREE.Vector3(
        -Math.sin(this.yaw)*Math.cos(this.pitch),
        Math.sin(this.pitch),
        -Math.cos(this.yaw)*Math.cos(this.pitch)
      );
      this.camera.lookAt(target.clone().add(look));
    } else {
      const cp=this.pitch; // 用鼠标 pitch 微调，但限制
      const p=this.mode==='god'?1.25:Math.max(-0.2,Math.min(1.0, this.pitch*0.7+0.25));
      const off=this._camTmp.set(
        Math.sin(this.yaw)*Math.cos(p)*dist,
        Math.sin(p)*dist+0.5,
        Math.cos(this.yaw)*Math.cos(p)*dist
      );
      let desired=target.clone().add(off);
      // 相机遮挡检测
      desired=this.avoidClipping(target, desired, dist);
      this.camera.position.lerp(desired, Math.min(1,dt*12));
      this.camera.lookAt(target);
    }
  }

  avoidClipping(from, to, dist){
    this.raycaster.set(from, to.clone().sub(from).normalize());
    this.raycaster.far=dist;
    const hits=this.raycaster.intersectObjects(this.world.solidMeshes, true);
    if(hits.length){
      const d=Math.max(1.5, hits[0].distance-0.4);
      return from.clone().add(to.clone().sub(from).normalize().multiplyScalar(d));
    }
    return to;
  }

  // 返回摄像机位置/朝向，用于交互射线
  getLookOrigin(){ return this.camera.position.clone(); }
  getLookDir(){
    const dir=new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return dir;
  }

  get position(){ return this.pos; }
}
