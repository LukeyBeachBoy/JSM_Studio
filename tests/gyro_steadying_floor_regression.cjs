const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const gui = path.resolve(__dirname, '../JSM_GUI/jsm_gui_tauri')
const ts = require(path.join(gui, 'node_modules/typescript'))
const cache = new Map()
function load(relative) {
 if(cache.has(relative))return cache.get(relative).exports
 const module={exports:{}};cache.set(relative,module)
 const js=ts.transpileModule(fs.readFileSync(path.join(gui,relative),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 new Function('module','exports','require',js)(module,module.exports,name=>name.startsWith('.')?load(path.relative(gui,path.resolve(gui,path.dirname(relative),name+'.ts'))):require(require.resolve(name,{paths:[gui]})))
 return module.exports
}
const curves=load('src/utils/accelCurve.ts')
const keymap=load('src/utils/keymap.ts')
const scope=load('src/utils/gyroSettingsScope.ts')
const serializer=load('src/utils/configSerializer.ts')
const params={curveType:'QUADRATIC',minSens:5,maxSens:21,minThreshold:0,maxThreshold:80,naturalVHalf:20,powerVRef:20,powerExponent:.5,sigmoidMid:20,sigmoidWidth:8,jumpTau:1.5}
const near=(a,b)=>assert(Math.abs(a-b)<.0001,`${a} != ${b}`)
const floor=(value,enabled=value>0)=>({...params,steadying:{cutoff:0,recovery:5,floor:value,enabled}})
const { effectiveGyroCurveParams } = load('src/utils/gyroSpeed.ts')
const dreamProfile = 'MIN_GYRO_SENS = 5 3\nMAX_GYRO_SENS = 21 6\nACCEL_CURVE = QUADRATIC\nMAX_GYRO_THRESHOLD = 80\nGYRO_CUTOFF_SPEED = 0.4\nGYRO_CUTOFF_RECOVERY = 5\n'
for (const start of ['0', '2 1.5']) {
 const tuned = dreamProfile + 'GYRO_STEADYING_FLOOR = ' + start
 for (const axis of ['x', 'y']) {
  const bypass = effectiveGyroCurveParams(tuned + '\nGYRO_STEADYING = OFF', tuned, axis)
  const original = effectiveGyroCurveParams(tuned, tuned, axis)
  const restored = effectiveGyroCurveParams(tuned + '\nGYRO_STEADYING = ON', tuned, axis)
  for (const v of [0.2, 0.4, 0.41, 2, 5, 40, 80]) {
   const expected = axis === 'x' ? 5 + 16 * (v / 80) ** 2 : 3 + 3 * (v / 80) ** 2
   near(curves.accelSensitivityAt(v, bypass), v < 0.4 ? 0 : expected)
   const noCutoff = {...original, steadying: {...original.steadying, cutoff: 0}}
   near(curves.accelSensitivityAt(v, original), v < 0.4 ? 0 : curves.accelSensitivityAt(v, noCutoff))
   near(curves.accelSensitivityAt(v, restored), curves.accelSensitivityAt(v, original))
  }
 }
}
near(curves.accelSensitivityAt(0,floor(2)),2)
near(curves.accelSensitivityAt(1,floor(2)),2.1739048)
near(curves.accelSensitivityAt(3,floor(2)),4.0630376)
// Endpoint slope and curvature must join the unmodified Quadratic response.
const dream=speed=>curves.accelSensitivityAt(speed,floor(2))
const base=speed=>curves.accelSensitivityAt(speed,params)
const h=.0001
assert.ok(Math.abs((dream(h)-dream(0))/h)<1e-6,'flat tangent at the floor')
assert.ok(Math.abs((dream(5)-dream(5-h))/h-(base(5+h)-base(5))/h)<2e-6,'matching slope at recovery')
const curvature=(fn,x)=>(fn(x+h)-2*fn(x)+fn(x-h))/(h*h)
assert.ok(Math.abs(curvature(dream,5)-curvature(base,5))<.0001,'matching curvature at recovery')
let previous=dream(0)
for(let i=1;i<=5000;i++){
 const speed=i/1000,current=dream(speed)
 assert.ok(current>=previous-1e-12&&current>=2&&current<=base(speed),'bounded monotonic transition without overshoot')
 previous=current
}
for(const speed of [5,5.000001,20,40,60,80,120])assert.equal(dream(speed),base(speed),'fast response is exactly unchanged')
near(curves.accelSensitivityAt(80,{...params,minThreshold:10}),17.25)
near(curves.accelSensitivityAt(90,{...params,minThreshold:10}),21)
for(const invalid of [-1,NaN,Infinity])near(curves.accelSensitivityAt(1,floor(invalid,true)),curves.accelSensitivityAt(1,floor(0,true)))
near(curves.accelSensitivityAt(1,floor(99)),curves.accelSensitivityAt(1,params))
for(const curveType of curves.ACCEL_CURVE_TYPES)for(const speed of [0,.001,1,3,4.99999,5,20,80,120]){
 const p={...params,curveType};const f=floor(2);f.curveType=curveType
 if(speed>=5)assert.equal(curves.accelSensitivityAt(speed,f),curves.accelSensitivityAt(speed,p))
 const legacy={...p,steadying:floor(0).steadying};const factor=Math.min(1,speed/5)
 assert.equal(curves.accelSensitivityAt(speed,legacy),factor*curves.accelSensitivityAt(speed*factor,p))
}
const source='RESET_MAPPINGS\nGYRO_SENS = 5 3\nGYRO_CUTOFF_RECOVERY = 5\nFUTURE_KEY = keep # comment\n'
assert.equal(keymap.parseSensitivityValues(source).steadyingFloorX,undefined)
let saved=keymap.updateKeymapEntry(source,'GYRO_STEADYING_FLOOR',[2,1.5])
let parsed=keymap.parseSensitivityValues(saved);assert.equal(parsed.steadyingFloorX,2);assert.equal(parsed.steadyingFloorY,1.5)
assert(saved.includes('FUTURE_KEY = keep # comment'))
saved=keymap.updateKeymapEntry(saved,'ZL,GYRO_STEADYING_FLOOR',[1,.75]);parsed=keymap.parseSensitivityValues(saved,{prefix:'ZL,'});assert.equal(parsed.steadyingFloorY,.75)
const exported=serializer.serializeConfig(serializer.parseConfigText(saved))
assert.equal(keymap.parseSensitivityValues(exported).steadyingFloorY,1.5)
assert.equal(keymap.parseSensitivityValues(exported,{prefix:'ZL,'}).steadyingFloorY,.75)
assert(scope.moveGyroSettingChord(saved,'ZL','ZR').includes('ZR,GYRO_STEADYING_FLOOR'))
assert.equal(keymap.parseSensitivityValues('GYRO_STEADYING_FLOOR = 2').steadyingFloorY,2)
assert.equal(keymap.parseSensitivityValues(keymap.removeKeymapEntry(saved,'GYRO_STEADYING_FLOOR')).steadyingFloorX,undefined)
// Relative floors follow the current axis and keep the saved fixed values intact.
const relative = dreamProfile + 'GYRO_CUTOFF_SPEED = 0\nGYRO_STEADYING_FLOOR = 1\nGYRO_STEADYING_RELATIVE = ON\nGYRO_STEADYING_PERCENT = 40 20\nGYRO_STEADYING_CURVE = NATURAL\n'
const response = (text,v,axis='x') => curves.accelSensitivityAt(v,effectiveGyroCurveParams(text,text,axis))
near(response(relative,0),2)
near(response(relative,0,'y'),.6)
near(response(relative.replace('5 3','8 3'),0),3.2)
near(response(relative.replace('RELATIVE = ON','RELATIVE = OFF'),0),1)
near(response(relative+'GYRO_STEADYING = OFF',0),5)
near(response('GYRO_SENS = 4\nGYRO_STEADYING_RELATIVE = ON\nGYRO_CUTOFF_RECOVERY = 10',0),1.6)
for(const [shape,blend] of [['NATURAL',.875],['LINEAR',.5],['SMOOTH',.5]]){
 const text=relative.replace('NATURAL',shape)
 near(response(text,2.5),2+blend*(3+16*(2.5/80)**2))
 near(response(text,50),11.25)
}
const {SteadyingModel, readSteadyingSettings}=load('src/utils/gyroSteadiness.ts')
for (const variant of ['', 'GYRO_SMOOTHING_DECAY = ON', 'ONE_EURO_FILTER']) {
 const settings=readSteadyingSettings('GYRO_SMOOTH_VERTICAL_ONLY = ON\nGYRO_SMOOTH_THRESHOLD = 5\nGYRO_SMOOTH_TIME = 0.02\n'+variant)
 const model=new SteadyingModel(settings)
 model.step(0,0)
 const [x,y]=model.step(80,1)
 near(x,80)
 assert(y>0 && y<1,variant+' should smooth vertical aim while panning')
}
const fixture=path.resolve(__dirname,'../tmp/gyro-steadying-native.csv')
const nativeSource = path.resolve(__dirname, '../JoyShockMapper/JoyShockMapper')
const nativeInputs = ['../tests/run_gyro_steadying_harness.py', 'src/main.cpp', 'include/GyroSteadying.h', ...['Natural','Power','Quadratic','Sigmoid','Jump'].map(c=>`src/${c}Curve.cpp`)].map(p=>path.join(nativeSource,p))
if (!fs.existsSync(fixture) || nativeInputs.some(p=>fs.statSync(p).mtimeMs>fs.statSync(fixture).mtimeMs)) require('node:child_process').execFileSync(process.env.PYTHON || 'python', [path.resolve(__dirname, '../JoyShockMapper/tests/run_gyro_steadying_harness.py')], { stdio: 'inherit' })
let count=0
for(const line of fs.readFileSync(fixture,'utf8').trim().split(/\r?\n/)){
 const [curve,minThreshold,value,speed,expected,minSens=5,maxSens=21]=line.split(',').map(Number)
 near(curves.accelSensitivityAt(speed,{...floor(value),curveType:curves.ACCEL_CURVE_TYPES[curve],minThreshold,minSens,maxSens}),expected);count++
}
console.log(`PASS: ${count} native/frontend parity samples, all curves, legacy behavior, clamping, config round trips and shifted settings`)
