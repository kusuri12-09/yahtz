const $=id=>document.getElementById(id);
const names=['에이스','듀얼','트리플','쿼드','펜타','헥사','초이스','포카드','풀하우스','스몰 스트레이트','라지 스트레이트','요트'];
const positions=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
const face=(v,mini=false)=>`<span class="face${mini?' mini':''}" aria-hidden="true">${Array.from({length:9},(_,i)=>`<i class="${positions[v].includes(i)?'pip':''}"></i>`).join('')}</span>`;
const icon=path=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
let state, busy=false, timer, last=-1, frame=0, bodies=[], drag=null, anchorDie=null;
function cancelDrag(){if(!drag)return;drag.ghost?.remove();drag.button.classList.remove('drag-source');$('rack').classList.remove('drop-target');drag=null;}
function setHeld(i,held,slot=null){if(busy||!state.rolls||state.scores.every(v=>v!==null))return;const slots=state.rackSlots.map(v=>v===i?null:v);if(held){const target=slot===null?slots.indexOf(null):slot;if(!Number.isInteger(target)||target<0||target>=5||slots[target]!==null)return;slots[target]=i;}state.held[i]=held;state.rackSlots=slots;state.holdOrder=slots.filter(v=>v!==null);persist();render();}
function bindDie(button,i,inRack=false){
 let moved=false;
 button.onclick=()=>{if(!moved)setHeld(i,!inRack);};
 button.onpointerdown=e=>{
  if(button.disabled||busy||e.button!==0||drag)return;
  moved=false;drag={button,i,inRack,id:e.pointerId,x:e.clientX,y:e.clientY};button.setPointerCapture(e.pointerId);
 };
 button.onpointermove=e=>{
  if(!drag||drag.button!==button||drag.id!==e.pointerId)return;
  if(!moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  if(!moved){moved=true;const r=button.getBoundingClientRect();drag.ghost=document.createElement('div');drag.ghost.className='drag-die';drag.ghost.innerHTML=face(state.dice[i]);drag.ghost.style.width=`${r.width}px`;drag.ghost.style.height=`${r.height}px`;document.body.append(drag.ghost);button.classList.add('drag-source');}
  drag.ghost.style.left=`${e.clientX}px`;drag.ghost.style.top=`${e.clientY}px`;
  const r=$('rack').getBoundingClientRect();$('rack').classList.toggle('drop-target',!inRack&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom);
 };
 button.onpointerup=e=>{
  if(!drag||drag.button!==button||drag.id!==e.pointerId)return;
  const inside=r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  const slot=moved?[...$('rack-slots').children].findIndex(b=>inside(b.getBoundingClientRect())):-1;
  const board=$('dice').getBoundingClientRect(),onBoard=moved&&inside(board);
  cancelDrag();
  if(slot>=0)setHeld(i,true,slot);
  else if(onBoard){const {size}=bounds();bodies[i].x=e.clientX-board.left-size/2;bodies[i].y=e.clientY-board.top-size/2;anchorDie=i;if(inRack)setHeld(i,false);else render();}
 };
 button.onpointercancel=()=>cancelDrag();
 button.onlostpointercapture=()=>{if(drag?.button===button)cancelDrag();};
}
function cube(v){const rest=[1,2,3,4,5,6].filter(n=>n!==v&&n!==7-v);return `<span class="cube">${[v,rest[0],rest[1],7-rest[1],7-rest[0],7-v].map(n=>`<span class="cube-side">${face(n)}</span>`).join('')}</span>`;}
function bounds(){const el=$('dice');const size=innerWidth<=560?42:innerWidth<=800?48:64;return {w:el.clientWidth,h:el.clientHeight,size};}
function separateDice(){
 const {w,h,size}=bounds(),gap=16,placed=[];
 const cols=Math.max(1,Math.floor((w-24+gap)/(size+gap))),rows=Math.max(1,Math.floor((h-28+gap)/(size+gap)));
 const slots=Array.from({length:cols*rows},(_,n)=>({x:cols===1?(w-size)/2:12+(n%cols)*(w-size-24)/(cols-1),y:rows===1?(h-size)/2:14+Math.floor(n/cols)*(h-size-28)/(rows-1)}));
 const ordered=bodies.map((body,index)=>({body,index})).sort((a,b)=>(b.index===anchorDie?1:0)-(a.index===anchorDie?1:0));
 ordered.forEach(({body:b,index:i})=>{if(state.held[i])return;b.x=Math.max(12,Math.min(w-size-12,b.x));b.y=Math.max(14,Math.min(h-size-14,b.y));
  const clear=p=>placed.every(other=>Math.abs(p.x-other.x)>=size+gap||Math.abs(p.y-other.y)>=size+gap);
  if(!clear(b)){const free=slots.filter(clear).sort((a,c)=>Math.hypot(a.x-b.x,a.y-b.y)-Math.hypot(c.x-b.x,c.y-b.y));if(free.length){b.x=free[0].x;b.y=free[0].y;}else{
   // A full grid always leaves enough room for five dice, even in the narrow layout.
   const active=bodies.map((body,index)=>({body,index})).filter(item=>!state.held[item.index]);
   active.forEach((item,n)=>Object.assign(item.body,slots[n]));
  }}placed.push(b);
 });
}
function arrange(){const {w,h,size}=bounds();if(!bodies.length)bodies=Array.from({length:5},(_,i)=>({x:(w-size)*(.22+(i%2)*.53),y:35+Math.floor(i/2)*(h-100)/3,rx:0,ry:0,rz:0}));if(!busy)separateDice();anchorDie=null;paint();}
function paint(){const buttons=$('dice').children;bodies.forEach((b,i)=>{if(!buttons[i])return;buttons[i].classList.toggle('settled',!busy||state.held[i]);buttons[i].style.transform=`translate3d(${b.x}px,${b.y-(b.z||0)}px,0) rotate(${b.rz}deg)`;buttons[i].querySelector('.cube').style.transform=`rotateX(${b.rx}deg) rotateY(${b.ry}deg)`;});}
function rollDice(){
 if($('roll').disabled||busy)return;
 busy=true;const final=state.dice.map((v,i)=>state.held[i]?v:Math.floor(Math.random()*6)+1);state.dice=final;render();
 const {w,h,size}=bounds(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 bodies.forEach((b,i)=>{if(state.held[i])return;b.vx=(Math.random()>.5?1:-1)*(220+Math.random()*260);b.vy=(Math.random()-.5)*650;b.vz=240+Math.random()*160;b.z=0;b.spinX=(Math.random()-.5)*1100;b.spinY=600+Math.random()*700;b.spinZ=(Math.random()-.5)*160;});
 const start=performance.now();let previous=start;
 function tick(now){const dt=Math.min((now-previous)/1000,.035);previous=now;const elapsed=now-start;
  bodies.forEach((b,i)=>{if(state.held[i])return;b.x+=b.vx*dt;b.y+=b.vy*dt;b.vz-=1050*dt;b.z+=b.vz*dt;if(b.z<0){b.z=0;b.vz=Math.abs(b.vz)*.43;}if(b.x<12||b.x>w-size-12){b.x=Math.max(12,Math.min(w-size-12,b.x));b.vx*=-.7;}if(b.y<14||b.y>h-size-14){b.y=Math.max(14,Math.min(h-size-14,b.y));b.vy*=-.7;}const drag=Math.exp(-1.7*dt);b.vx*=drag;b.vy*=drag;b.rx+=b.spinX*dt;b.ry+=b.spinY*dt;b.rz+=b.spinZ*dt;b.spinX*=drag;b.spinY*=drag;b.spinZ*=drag;
  });
  for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){if(state.held[i]||state.held[j])continue;const a=bodies[i],b=bodies[j],dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy),min=size*1.32;if(dist<min){const nx=dist?dx/dist:1,ny=dist?dy/dist:0,over=min-dist;a.x-=nx*over*.5;a.y-=ny*over*.5;b.x+=nx*over*.5;b.y+=ny*over*.5;const speed=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(speed<0){a.vx+=speed*nx*.8;a.vy+=speed*ny*.8;b.vx-=speed*nx*.8;b.vy-=speed*ny*.8;}}}
  if(elapsed>1100){const progress=Math.min(1,(elapsed-1100)/650),ease=1-Math.pow(1-progress,3);bodies.forEach((b,i)=>{if(state.held[i])return;if(b.targetX===undefined){b.startX=b.rx;b.startY=b.ry;b.startZ=b.rz;b.targetX=Math.round(b.rx/360)*360;b.targetY=Math.round(b.ry/360)*360;b.targetZ=Math.round(b.rz/360)*360;b.spinX=0;b.spinY=0;b.spinZ=0;}b.rx=b.startX+(b.targetX-b.startX)*ease;b.ry=b.startY+(b.targetY-b.startY)*ease;b.rz=b.startZ+(b.targetZ-b.startZ)*ease;});}
  paint();if(elapsed<(reduced?0:1850)){frame=requestAnimationFrame(tick);return;}
  bodies.forEach((b,i)=>{if(state.held[i])return;b.rx=0;b.ry=0;b.rz=0;b.z=0;delete b.targetX;delete b.targetY;});state.dice=final;state.rolls++;busy=false;persist();render();
 }
 frame=requestAnimationFrame(tick);
}
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
let best=Number(read('yacht-best',0))||0;
let dark=read('yacht-dark',false);
function theme(){document.documentElement.dataset.theme=dark?'dark':'light';$('theme').innerHTML=icon(dark?'M20 13A9 9 0 0 1 11 4a9 9 0 1 0 9 9Z':'M12 3v2m0 14v2M3 12h2m14 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0');}
function symbol(i){if(i<6)return face(i+1);if(i===6)return '<span class="sum">Σ</span>';if(i===7)return face(4)+'<span class="mult">×4</span>';if(i===8)return face(3,true)+face(2,true);if(i===9)return '<span class="sequence">1234</span>';if(i===10)return '<span class="sequence">12345</span>';return face(5)+'<span class="mult">×5</span>';}
function persist(){save('yacht-game',state);}
function render(){
 cancelDrag();
 const order=Array.isArray(state.rackSlots)?state.rackSlots:Array.isArray(state.holdOrder)?state.holdOrder:[];
 const seen=new Set();state.rackSlots=Array.from({length:5},(_,slot)=>{const i=order[slot];if(!Number.isInteger(i)||i<0||i>=5||!state.held[i]||seen.has(i))return null;seen.add(i);return i;});
 state.held.forEach((held,i)=>{if(held&&!seen.has(i))state.rackSlots[state.rackSlots.indexOf(null)]=i;});
 state.holdOrder=state.rackSlots.filter(v=>v!==null);
 $('sort-rack').disabled=busy||state.holdOrder.length<2;
 const done=state.scores.every(v=>v!==null),t=Yacht.totals(state.scores);
 if(t.total>best){best=t.total;save('yacht-best',best);}
 $('total').textContent=t.total;$('best').textContent=best;
 $('total').parentElement.setAttribute('aria-label',`총점 ${t.total}`);$('best').parentElement.setAttribute('aria-label',`최고 점수 ${best}`);
 $('turn').innerHTML=`${Math.min(12,state.scores.filter(v=>v!==null).length+1)} <span>/ 12</span>`;
 document.querySelector('main').classList.toggle('complete',done);
 $('dice').innerHTML=state.dice.map((v,i)=>`<button class="die" aria-label="주사위 ${i+1}, ${v}" aria-pressed="${state.held[i]}" ${state.held[i]?'hidden':''} ${!state.rolls||done||busy?'disabled':''}>${cube(v)}</button>`).join('');
 $('rack-slots').innerHTML=state.rackSlots.map((i,slot)=>{const occupied=i!==null;return `<button class="rack-slot ${occupied?'occupied':''}" ${occupied?`data-die="${i}"`:''} aria-label="${occupied?`주사위 ${i+1}, ${state.dice[i]}, 고정 해제`:`빈 배치대 ${slot+1}`}" ${!occupied||busy||done?'disabled':''}>${occupied?face(state.dice[i]):''}</button>`;}).join('');
 $('rack').querySelectorAll('button[data-die]').forEach(b=>bindDie(b,Number(b.dataset.die),true));
 arrange();
 $('dice').querySelectorAll('button').forEach((b,i)=>bindDie(b,i));
 $('rolls').innerHTML=Array.from({length:3},(_,i)=>`<i class="${i<3-state.rolls?'available':''}"></i>`).join('');
 $('rolls').setAttribute('aria-label',`남은 굴리기 ${3-state.rolls}회`);
 $('roll').disabled=state.rolls>=3||done||busy||state.held.every(Boolean);
 $('sheet').innerHTML=names.map((name,i)=>{const filled=state.scores[i]!==null,value=filled?state.scores[i]:state.rolls?Yacht.score(state.dice,i):null;return `<button class="category ${filled?'filled':'preview'} ${i===last?'last':''}" aria-label="${name}${value===null?'':`, ${value}점`}${filled?', 기록됨':''}" ${filled||!state.rolls||busy||done?'disabled':''}><span class="symbol" aria-hidden="true">${symbol(i)}</span>${value===null?'<span class="dash"></span>':`<strong>${value}</strong>`}</button>`;}).join('');
 $('sheet').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{if(busy||!state.rolls||state.scores[i]!==null)return;state.scores[i]=Yacht.score(state.dice,i);state.rolls=0;state.held.fill(false);state.holdOrder=[];state.rackSlots=Array(5).fill(null);last=i;persist();render();});
 $('upper').textContent=`${t.upper} / 63`;$('bonus-progress').style.width=`${Math.min(t.upper/63*100,100)}%`;document.querySelector('.bonus').classList.toggle('earned',t.bonus>0);
}
function reset(){cancelDrag();clearTimeout(timer);cancelAnimationFrame(frame);bodies=[];anchorDie=null;busy=false;state={dice:[1,2,3,4,5],held:Array(5).fill(false),holdOrder:[],rackSlots:Array(5).fill(null),rolls:0,scores:Array(12).fill(null)};last=-1;persist();render();}
$('roll').onclick=rollDice;
$('sort-rack').onclick=()=>{if(busy)return;const sorted=state.rackSlots.filter(v=>v!==null).sort((a,b)=>state.dice[a]-state.dice[b]);state.rackSlots=Array.from({length:5},(_,i)=>sorted[i]??null);state.holdOrder=sorted;persist();render();};
window.addEventListener('resize',()=>{if(!busy)arrange();});
window.addEventListener('blur',cancelDrag);
$('restart').onclick=()=>{reset();$('settings-modal').close();};
$('settings').onclick=()=>$('settings-modal').showModal();
$('close-settings').onclick=()=>$('settings-modal').close();
$('settings-modal').onclick=e=>{if(e.target===$('settings-modal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}};
$('theme').onclick=()=>{dark=!dark;save('yacht-dark',dark);theme();};
state=read('yacht-game',null);
if(!state||!Array.isArray(state.dice)||state.dice.length!==5||!state.dice.every(v=>Number.isInteger(v)&&v>=1&&v<=6)||!Array.isArray(state.held)||state.held.length!==5||!state.held.every(v=>typeof v==='boolean')||!Number.isInteger(state.rolls)||state.rolls<0||state.rolls>3||!Array.isArray(state.scores)||state.scores.length!==12||!state.scores.every(v=>v===null||(Number.isInteger(v)&&v>=0&&v<=50)))reset();else render();
theme();
