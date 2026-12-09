const assert = require('node:assert/strict')
const { sedanProfile:p, validateProfile } = require('../.test-build/EngineAudioProfiles.js')
const { mixWeights } = require('../.test-build/EngineMixer.js')
const { VirtualTransmission } = require('../.test-build/VirtualTransmission.js')
validateProfile(p)
for(let r=850;r<=6460;r+=17) for(const l of [0,.5,1]) {
 const w=mixWeights(p,r,l); assert.ok(Math.abs(w.reduce((s,x)=>s+x.gain**2,0)-1)<1e-9); assert.ok(w.every(x=>Number.isFinite(x.rate)&&x.gain>=0))
}
const t=new VirtualTransmission(p)
let s; for(let i=0;i<120;i++)s=t.update({speedKmh:19,throttle:1,isOnGround:true},1/120)
assert.equal(s.gear,1);const before=s.rpm
s=t.update({speedKmh:21,throttle:1,isOnGround:true},1/120);assert.equal(s.gear,2);assert.equal(s.shifted,true)
for(let i=0;i<100;i++)s=t.update({speedKmh:21,throttle:1,isOnGround:true},1/120)
assert.ok(s.rpm<before);assert.equal(s.gear,2)
t.reset();s=t.update({speedKmh:0,throttle:0,isOnGround:true},1/120);assert.equal(s.rpm,p.idleRPM)
console.log('Core tests passed')
