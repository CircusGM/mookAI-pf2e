import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.MouseEvent = class { constructor(type, options) { Object.assign(this, options); } };
globalThis.Hooks = {on() {}, once() {}};
globalThis.game = {user:{settings:{showCheckDialogs:true}},system: {id:'pf2e'}, scenes:{active:{grid:{distance:5}}}, settings:{get:()=>false}};
const {MookModelPF2} = await import('../scripts/mookPF2e.js');
const {ActionType} = await import('../../mookAI-12/scripts/mookModel.js');
function fixture(speed=25) {
 const rolls=[];
 const item={name:'Jaws',isMelee:true};
 const strike={type:'strike',canAttack:true,ready:true,item,totalModifier:10,variants:[0,1,2].map(i=>({roll:async opts=>{rolls.push({i,opts});return {};}}))};
 const actor={system:{actions:[strike],movement:{speeds:{land:{value:speed}}}},getReach:()=>10};
 const model=new MookModelPF2({actor},{standardMeleWeaponTileRange:1,standardRangedWeaponTileRange:12});
 model.startTurn();
 return {model,rolls,strike};
}
test('PF2e 8 strikes use canAttack/item and actor reach',()=>{
 const {model}=fixture();
 assert.equal(model.meleWeapons.length,1);
 assert.equal(model.meleRange,2);
 assert.equal(model.rangedWeapons.length,0);
});
test('one Stride leaves two strikes with increasing MAP',async()=>{
 const {model,rolls,strike}=fixture();
 model.recordMovement(5);
 while(model.canAttack) await model.attack({actionType:ActionType.ATTACK,data:{weapon:strike}});
 assert.deepEqual(rolls.map(r=>r.i),[0,1]);
 assert.equal(rolls[0].opts.skipDialog,true);
});
test('zero speed prevents movement but still permits adjacent attacks',async()=>{
 const {model}=fixture(0);
 assert.equal(model.time,0);
 assert.equal(model.canAttack,true);
});
test('a canceled strike aborts without spending an action',async()=>{
 const {model,strike}=fixture();
 strike.variants[0].roll=async()=>null;
 await assert.rejects(model.attack({actionType:ActionType.ATTACK,data:{weapon:strike}}),/canceled/);
 assert.equal(model.actionsRemaining,3);
 assert.equal(model.currentMAP,0);
});
test('NPC dialog bypass follows both values of the user preference', async () => {
 for (const preference of [true,false]) {
  game.user.settings.showCheckDialogs=preference;
  const {model,strike,rolls}=fixture();
  await model.attack({actionType:ActionType.ATTACK,data:{weapon:strike}});
  assert.equal(rolls[0].opts.event.shiftKey,preference);
 }
});
test('two Strides leave one strike and three Strides leave none',()=>{
 const {model}=fixture(15);
 model.recordMovement(5);
 assert.equal(model.canAttack,true);
 model.actionsRemaining--;
 assert.equal(model.canAttack,false);
 model.startTurn();
 model.recordMovement(9);
 assert.equal(model.canAttack,false);
});
test('an asynchronous damage consumer retains the explicit target before the strike completes',async()=>{
 const old=game.settings.get;
 game.settings.get=(_,key)=>key==='AttackResolutionDelay'?60:false;
 try {
  const {model,strike}=fixture();
  const target={id:'hero',document:{id:'hero'}};
  game.user.targets=new Set([target]);
  let observed,finished=false;
  strike.variants[0].roll=async options=>{
   assert.equal(options.target,target,'PF2e expects a Token, not a TokenDocument');
   setTimeout(()=>{observed={target:[...game.user.targets][0],finished};},25);
   return {};
  };
  await model.attack({actionType:ActionType.ATTACK,data:{weapon:strike,target}});
  finished=true;
  game.user.targets.clear();
  assert.deepEqual(observed,{target,finished:false});
 } finally {game.settings.get=old;}
});
