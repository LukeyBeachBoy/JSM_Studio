// Trigger-scaled gyro (GYRO_TRIGGER_*): the editor's model (utils/gyroTriggerScale.ts)
// must give the same speed, the same crossings and read the same text as the
// mapper (include/GyroTriggerScale.h and the GyroTriggerStops parser in
// src/operators.cpp). A layer must not inherit it from Default (utils/layers.ts
// LAYER_SCOPED_SETTINGS; the composer's half is a Rust unit test).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = path.join(__dirname, '..')
const gui = path.join(root, 'JSM_GUI/jsm_gui_tauri')
const ts = require(path.join(gui, 'node_modules/typescript'))
const cache = new Map()
function load(relative) {
  if (cache.has(relative)) return cache.get(relative).exports
  const module = { exports: {} }; cache.set(relative, module)
  const js = ts.transpileModule(fs.readFileSync(path.join(gui, relative), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  new Function('module', 'exports', 'require', js)(module, module.exports, name => name.startsWith('.') ? load(path.relative(gui, path.resolve(gui, path.dirname(relative), name + '.ts'))) : require(require.resolve(name, { paths: [gui] })))
  return module.exports
}
const model = load('src/utils/gyroTriggerScale.ts')
const layers = load('src/utils/layers.ts')
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-3, `${label}: ${a} != ${b}`)

// ---- Parsing and writing.
assert.deepEqual(model.parseStops('0:40 60:100'), [{ pull: 0, speed: 40 }, { pull: 60, speed: 100 }])
assert.deepEqual(model.parseStops('90:25:silent 10:80'), [{ pull: 10, speed: 80 }, { pull: 90, speed: 25, silent: true }], 'sorted, silent kept')
assert.deepEqual(model.parseStops('50:70 50:30'), [{ pull: 50, speed: 30 }], 'one stop per position, the later wins')
assert.deepEqual(model.parseStops('NONE'), [])
for (const bad of ['', '50', '50:', ':50', '50:70:loud', '101:50', '50:201', '-1:50', 'abc:10', '50:70 x'])
  assert.equal(model.parseStops(bad), null, `rejects "${bad}"`)
assert.equal(model.formatStops([{ pull: 60, speed: 100 }, { pull: 0, speed: 40.555 }]), '0:40.56 60:100')
assert.equal(model.formatStops([]), 'NONE')

// ---- Speed at a pull.
const rest = [{ pull: 30, speed: 50 }, { pull: 80, speed: 25 }]
near(model.smoothSpeed(rest, 0), 100, 'no stop at 0: a released trigger is normal speed')
near(model.smoothSpeed(rest, 15), 75, 'blends from the implied rest stop')
near(model.smoothSpeed(rest, 55), 37.5, 'between stops')
near(model.smoothSpeed(rest, 95), 25, 'holds the last stop')
const easeIn = [{ pull: 0, speed: 40 }, { pull: 100, speed: 100 }]
near(model.smoothSpeed(easeIn, 0), 100, 'a released trigger is always normal speed, even with a stop at 0')
near(model.smoothSpeed(easeIn, 1), 40.6, 'a stop at 0 applies from the lightest touch')
near(model.speedAt(easeIn, 0.5, 'STEP'), 100, 'step: released is normal speed too')
near(model.speedAt(easeIn, 1, 'STEP'), 40, 'step: a stop at 0 from the lightest touch')
near(model.smoothSpeed(easeIn, 50), 70, 'and ramps back up')
near(model.speedAt(rest, 29, 'STEP'), 100, 'step: normal before the first stop')
near(model.speedAt(rest, 30, 'STEP'), 50, 'step: jumps at the stop')
near(model.speedAt(rest, 79, 'STEP'), 50, 'step: holds until the next')
near(model.speedAt(rest, 80, 'STEP'), 25, 'step: next stop')
near(model.speedAt(easeIn, 99, 'STEP'), 40, 'step: a stop at 0 holds until 100')

// ---- Steady: the acceleration comes out by the first stop.
near(model.steadyWeight(rest, 0, 0, 'SMOOTH'), 0, 'released: never steadied')
near(model.steadyWeight(rest, 15, 0, 'SMOOTH'), 0.5, 'smooth: fades in up to the first stop')
near(model.steadyWeight(rest, 60, 1, 'SMOOTH'), 1, 'smooth: complete past it')
near(model.steadyWeight(rest, 29, 0, 'STEP'), 0, 'step: off before the first stop')
near(model.steadyWeight(rest, 30, 1, 'STEP'), 1, 'step: on at it')
near(model.steadyWeight(easeIn, 2, 1, 'SMOOTH'), 1, 'a stop at 0: steady from the lightest touch')
near(model.responseAt(rest, 15, 'SMOOTH', 'KEEP').steady, 0, 'Keep never steadies')
const curveParams = { curveType: 'LINEAR', minSens: 1, maxSens: 3, minThreshold: 0, maxThreshold: 100, naturalVHalf: 1, powerVRef: 1, powerExponent: 1, sigmoidMid: 1, sigmoidWidth: 1, jumpTau: 1 }
near(model.aimingSensitivityAt(100, curveParams, { speed: 50, steady: 0 }), 1.5, 'keep: the curve scaled')
near(model.aimingSensitivityAt(100, curveParams, { speed: 50, steady: 1 }), 0.5, 'steady: flattened to its bottom, then scaled')
near(model.aimingSensitivityAt(100, curveParams, { speed: 100, steady: 0.5 }), 2, 'half steady: half way down')
assert.equal(model.referencePull(rest), 30); assert.equal(model.referencePull(easeIn), 100)
assert.equal(model.readTriggerScale('GYRO_TRIGGER_CURVE = steady').curve, 'STEADY')
assert.equal(model.readTriggerScale('').curve, 'KEEP')

// ---- Quick pulls and releases: what a fight needs.
{
  const stops = model.parseStops('15:70 70:40')
  const quick = { pullMs: 150, releaseMs: 150, easeOff: 5, engageMs: 100 }
  const run = (timeline, tracker = new model.TriggerTracker()) => timeline.map(([pull, ms]) => tracker.update(stops, pull, 'SMOOTH', 'KEEP', ms / 1000, quick))
  // Hip fire to aiming in one fast pull: normal speed all the way and while held, no buzzing through the stops.
  const tracker = new model.TriggerTracker()
  const pulled = run([[0, 10], [35, 10], [75, 10], [100, 10], ...Array.from({ length: 30 }, () => [100, 10])], tracker)
  assert.ok(pulled.every(r => r.speed === 100), 'a quick pull keeps normal speed while held')
  assert.ok(pulled.every(r => r.crossed === -1), 'and does not buzz through the stops')
  assert.equal(pulled.at(-1).phase, 'skipping')
  // Easing off engages the stops, blending in rather than jumping.
  const eased = run([[94, 10], ...Array.from({ length: 12 }, () => [94, 10])], tracker)
  assert.equal(eased[0].phase, 'engaged', 'easing off engages the stops')
  assert.ok(eased[0].speed > 90, 'blending in, not jumping')
  near(eased.at(-1).speed, 40, 'then the stop’s speed')
  // A fast release goes straight to normal speed, with no sweep through 70%.
  const released = run([[60, 10], [25, 10], [5, 10], [0, 10]], tracker)
  assert.ok(released.every(r => r.speed === 100), 'a quick release is normal speed at once')
  assert.ok(released.every(r => r.crossed === -1), 'and silent')
  // A deliberate pull still gets the stops, and the haptic of the stop it reached in the window.
  const slow = run([[0, 10], ...Array.from({ length: 10 }, (_, i) => [3 * (i + 1), 20])])
  assert.equal(slow.at(-1).phase, 'engaged', 'a slow pull engages after the window')
  assert.ok(slow.some(r => r.crossed === 0), 'and plays the stop it passed')
  // Off: identical to having no quick settings at all.
  const off = new model.TriggerTracker(), plain = new model.TriggerTracker()
  for (const [pull, ms] of [[0, 10], [50, 10], [100, 10], [10, 10]]) {
    const a = off.update(stops, pull, 'STEP', 'KEEP', ms / 1000, model.QUICK_OFF), b = plain.update(stops, pull, 'STEP', 'KEEP')
    assert.equal(a.speed, b.speed); assert.equal(a.crossed, b.crossed)
  }
  const read = model.readTriggerScale('GYRO_TRIGGER_QUICK_PULL = 180\nGYRO_TRIGGER_EASE_OFF = 8')
  assert.deepEqual(read.quick, { pullMs: 180, releaseMs: 0, easeOff: 8, engageMs: 100 })
}

// ---- Hysteresis: a finger resting on a stop does not chatter.
let level = 0
level = model.advanceLevel(rest, 30.5, level); assert.equal(level, 1)
level = model.advanceLevel(rest, 29, level); assert.equal(level, 1, 'within the hysteresis band')
level = model.advanceLevel(rest, 27.9, level); assert.equal(level, 0, 'past the band')
assert.equal(model.advanceLevel(easeIn, 0, 0), 1, 'a stop at 0 is always passed')

// ---- Editing.
const added = model.addStop(easeIn, 42, 'SMOOTH')
assert.deepEqual(added.stops[1], { pull: 42, speed: 65 }, 'a new stop takes the curve’s speed there, so nothing jumps')
assert.equal(added.index, 1)
assert.equal(model.addStop(easeIn, 0.5, 'SMOOTH'), null, 'too close to an existing stop')
assert.deepEqual(model.movePull(added.stops, 1, 150).map(stop => stop.pull), [0, 99, 100], 'kept below its right neighbour')
assert.deepEqual(model.pullBounds(added.stops, 1), [1, 99])
assert.deepEqual(model.setSilent(added.stops, 1, true)[1], { pull: 42, speed: 65, silent: true })

// ---- Reading a configuration.
const read = model.readTriggerScale('GYRO_TRIGGER_SCALE = left\nGYRO_TRIGGER_STOPS = 20:60 70:30:silent\nGYRO_TRIGGER_BLEND = STEP\nGYRO_TRIGGER_HAPTIC_INTENSITY = 70\n')
assert.equal(read.source, 'LEFT'); assert.equal(read.blend, 'STEP'); assert.equal(read.hapticIntensity, 70); assert.equal(read.hapticSide, 0)
assert.equal(model.triggerScaleStatus(read), 'LT · 2 stops · Step')
assert.equal(model.readTriggerScale('').source, 'OFF')
assert.equal(model.readTriggerScale('GYRO_TRIGGER_STOPS = nonsense').stopsDefaulted, true)
const turnedOn = model.writeSource('', 'RIGHT', model.readTriggerScale(''))
assert.match(turnedOn, /GYRO_TRIGGER_SCALE = RIGHT/); assert.match(turnedOn, /GYRO_TRIGGER_STOPS = 0:50 100:100/); assert.match(turnedOn, /GYRO_TRIGGER_HAPTIC_INTENSITY = 50/)

// ---- Layers do not inherit it.
const profile = [
  'GYRO_TRIGGER_SCALE = LEFT', 'GYRO_TRIGGER_STOPS = 0:40 100:100', 'ZL = RMOUSE',
  '# @layer {"id":"drive","name":"Driving","overrides":{"ZL":"X_LT"}}',
  '# @layer {"id":"aim","name":"Aiming","overrides":{"GYRO_TRIGGER_SCALE":"LEFT"}}',
].join('\n')
const value = (text, key) => { let found; for (const line of text.split(/\r?\n/)) { const m = line.match(/^\s*([^=#]+?)\s*=\s*(.*)$/); if (m && m[1].toUpperCase() === key) found = m[2].trim() } return found }
assert.equal(value(layers.projectLayer(profile, 'drive'), 'GYRO_TRIGGER_SCALE'), 'OFF', 'a layer that does not set it shows it off')
assert.equal(value(layers.projectLayer(profile, 'drive'), 'GYRO_TRIGGER_STOPS'), '0:40 100:100', 'other trigger settings still inherit')
assert.equal(value(layers.projectLayer(profile, 'aim'), 'GYRO_TRIGGER_SCALE'), 'LEFT', 'a layer that sets it keeps it')
// Turning it on in a layer to the same value as Default is still the layer's own.
const drive = layers.projectLayer(profile, 'drive')
const folded = layers.foldLayer(profile, 'drive', drive.replace(/GYRO_TRIGGER_SCALE = OFF/, 'GYRO_TRIGGER_SCALE = LEFT'))
assert.equal(layers.readLayers(folded).find(layer => layer.id === 'drive').overrides.GYRO_TRIGGER_SCALE, 'LEFT')
assert.equal(value(layers.projectLayer(folded, 'drive'), 'GYRO_TRIGGER_SCALE'), 'LEFT')
// An unrelated edit in the layer does not store the off value.
const edited = layers.foldLayer(profile, 'drive', drive.replace('ZL = X_LT', 'ZL = X_RT'))
assert.deepEqual(layers.readLayers(edited).find(layer => layer.id === 'drive').overrides, { ZL: 'X_RT' })
// Default itself is unaffected, and an ordinary setting still drops back to inheriting.
assert.equal(value(layers.defaultLayer(profile), 'GYRO_TRIGGER_SCALE'), 'LEFT')
const same = layers.foldLayer(profile, 'drive', drive + '\nGYRO_TRIGGER_STOPS = 0:40 100:100')
assert.equal(layers.readLayers(same).find(layer => layer.id === 'drive').overrides.GYRO_TRIGGER_STOPS, undefined)
// Copying Default's setup into a layer.
const copied = model.copyTriggerScale('ZL = X_LT\nGYRO_TRIGGER_SCALE = OFF', layers.defaultLayer(profile))
assert.equal(value(copied, 'GYRO_TRIGGER_SCALE'), 'LEFT'); assert.equal(value(copied, 'GYRO_TRIGGER_STOPS'), '0:40 100:100')

// ---- The mapper agrees: compile the real header and parser.
const vcvars = 'C:/Program Files (x86)/Microsoft Visual Studio/2022/BuildTools/VC/Auxiliary/Build/vcvars64.bat'
if (!fs.existsSync(vcvars)) {
  console.log('gyro trigger scale: TS checks passed; C++ parity skipped (no MSVC Build Tools)')
  process.exit(0)
}
const operators = fs.readFileSync(path.join(root, 'JoyShockMapper/JoyShockMapper/src/operators.cpp'), 'utf8').replace(/\r\n/g, '\n')
const slice = (from, to) => { const a = operators.indexOf(from), b = operators.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return operators.slice(a, b) }
const getFloat = slice('static optional<float> getFloat', '\n}\n') + '\n}\n'
const parser = slice('// "pull:speed[:silent] ..."', 'bool operator==(const GyroTriggerStops')
const include = path.join(root, 'JoyShockMapper/JoyShockMapper/include').replace(/\\/g, '/')
const cases = [
  { stops: '30:50 80:25', pulls: [0, 15, 29, 30, 55, 79, 80, 95, 100] },
  { stops: '0:40 100:100', pulls: [0, 0.5, 1, 50, 99, 100] },
  { stops: '15:70 70:40:silent', pulls: [0, 14.9, 15, 40, 70, 100] },
  { stops: '0:100 50:150 100:20', pulls: [0, 25, 50, 75, 100] },
]
// A pull sequence for the tracker: in, resting on a stop, back out.
const sequence = [0, 10, 31, 29, 28.5, 27.9, 60, 85, 81, 77.9, 40, 0]
// Quick pulls and releases: [pull %, ms since the last poll] per poll. Times
// avoid exact multiples of the windows, where float and double sums differ.
const hold = (pull, polls, ms = 11) => Array.from({ length: polls }, () => [pull, ms])
const timelines = [
  // A fast pull to the end skips the stops, holds normal, eases off to engage, then a fast release.
  [[0, 10], [30, 10], [65, 10], [96, 10], [100, 10], ...hold(100, 5), [97, 10], [93, 10], ...hold(93, 15), [60, 10], [20, 10], [0, 10], ...hold(0, 3)],
  // A slow pull engages after the window and plays the stop it reached; a slow release passes through.
  [[0, 10], ...Array.from({ length: 20 }, (_, i) => [4 * (i + 1), 23]), ...hold(80, 15), ...Array.from({ length: 16 }, (_, i) => [80 - 5 * (i + 1), 23]), ...hold(0, 3)],
  // A fast drop that stops partway re-engages there and blends in.
  [[0, 10], ...Array.from({ length: 10 }, (_, i) => [8 * (i + 1), 35]), ...hold(80, 15), [60, 10], [40, 10], [35, 10], ...hold(35, 20)],
  // Released between polls, and a quick pull that is let go before the end.
  [[0, 10], [40, 10], [70, 10], [20, 10], [0, 10], [50, 10], ...hold(50, 25)],
]
const quickCases = [
  { stops: '15:70 70:40', blend: 'STEP', quick: { pullMs: 150, releaseMs: 150, easeOff: 5, engageMs: 100 } },
  { stops: '0:50 100:100', blend: 'SMOOTH', quick: { pullMs: 150, releaseMs: 150, easeOff: 5, engageMs: 100 } },
  { stops: '30:50 80:25', blend: 'SMOOTH', quick: { pullMs: 0, releaseMs: 200, easeOff: 5, engageMs: 0 } },
  { stops: '30:50 80:25', blend: 'STEP', quick: { pullMs: 125, releaseMs: 0, easeOff: 10, engageMs: 50 } },
]
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gyro-trigger-tests-'))
const cpp = path.join(work, 'test.cpp')
fs.writeFileSync(cpp, `
#include <iostream>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>
#include <optional>
#include <cstring>
#include <cmath>
#include <algorithm>
#include "${include}/GyroTriggerScale.h"
using namespace std;
struct GyroTriggerStops { vector<gyro_trigger::Stop> stops; };
${getFloat}
${parser}
int main() {
  cout << fixed << setprecision(4);
  const char *cases[] = { ${cases.map(c => JSON.stringify(c.stops)).join(', ')} };
  const vector<vector<float>> pulls = { ${cases.map(c => `{ ${c.pulls.map(p => 'float(' + p + ')').join(', ')} }`).join(', ')} };
  for (size_t c = 0; c < pulls.size(); ++c) {
    GyroTriggerStops value; stringstream in(cases[c]); in >> value;
    if (in.fail()) { cout << "PARSE_FAIL\\n"; continue; }
    stringstream echo; echo << value; cout << "ECHO " << echo.str() << "\\n";
    for (float p : pulls[c]) {
      gyro_trigger::Tracker smooth, step;
      const auto s = smooth.update(value.stops, p / 100.f, false), t = step.update(value.stops, p / 100.f, true);
      cout << "S " << s.scale * 100.f << " T " << t.scale * 100.f << " W " << s.steady << " V " << t.steady << "\\n";
    }
    gyro_trigger::Tracker tracker;
    for (float p : { ${sequence.map(p => 'float(' + p + ')').join(', ')} }) {
      auto r = tracker.update(value.stops, p / 100.f, true);
      cout << "Q " << r.crossed << " " << (r.pressed ? 1 : 0) << "\\n";
    }
  }
  const char *quickStops[] = { ${quickCases.map(c => JSON.stringify(c.stops)).join(', ')} };
  const bool quickStep[] = { ${quickCases.map(c => c.blend === 'STEP' ? 'true' : 'false').join(', ')} };
  const float quickSettings[][4] = { ${quickCases.map(c => '{ float(' + c.quick.pullMs / 1000 + '), float(' + c.quick.releaseMs / 1000 + '), float(' + c.quick.easeOff / 100 + '), float(' + c.quick.engageMs / 1000 + ') }').join(', ')} };
  const vector<vector<pair<float, float>>> timelines = { ${timelines.map(t => '{ ' + t.map(([p, ms]) => '{ float(' + p + '), float(' + ms + ') }').join(', ') + ' }').join(', ')} };
  for (size_t c = 0; c < ${quickCases.length}; ++c) {
    GyroTriggerStops value; stringstream in(quickStops[c]); in >> value;
    gyro_trigger::Quick quick; quick.pullSeconds = quickSettings[c][0]; quick.releaseSeconds = quickSettings[c][1]; quick.easeOff = quickSettings[c][2]; quick.engageSeconds = quickSettings[c][3];
    for (const auto &timeline : timelines) {
      gyro_trigger::Tracker tracker;
      for (const auto &[pull, ms] : timeline) {
        auto r = tracker.update(value.stops, pull / 100.f, quickStep[c], ms / 1000.f, quick);
        cout << "K " << r.scale * 100.f << " " << r.weight << " " << r.crossed << " " << (r.pressed ? 1 : 0) << " " << int(r.phase) << "\\n";
      }
    }
  }
  for (const char *bad : { "", "50", "50:70:loud", "101:50", "50:201", "abc:10", "50:70 x" }) {
    GyroTriggerStops value; stringstream in(bad); in >> value; cout << "BAD " << (in.fail() ? 1 : 0) << "\\n";
  }
}
`)
const exe = path.join(work, 'test.exe'), bat = path.join(work, 'build.bat')
fs.writeFileSync(bat, `@echo off\r\ncall "${vcvars}" >nul\r\ncl /nologo /EHsc /std:c++17 "${cpp}" /Fe:"${exe}"\r\n`)
const build = spawnSync('cmd.exe', ['/d', '/c', bat], { cwd: work, encoding: 'utf8' })
assert.equal(build.status, 0, build.stdout + build.stderr)
const run = spawnSync(exe, { encoding: 'utf8', timeout: 30000 })
assert.equal(run.status, 0, run.stderr)
const lines = run.stdout.trim().split(/\r?\n/)
let at = 0
for (const c of cases) {
  const stops = model.parseStops(c.stops)
  assert.equal(lines[at++], `ECHO ${model.formatStops(stops)}`, `mapper echoes ${c.stops} as the editor writes it`)
  for (const p of c.pulls) {
    const [, s, , t, , w, , v] = lines[at++].split(' ')
    near(Number(s), model.smoothSpeed(stops, p), `smooth ${c.stops} @${p}`)
    near(Number(t), model.speedAt(stops, p, 'STEP'), `step ${c.stops} @${p}`)
    near(Number(w), model.responseAt(stops, p, 'SMOOTH', 'STEADY').steady, `smooth steady ${c.stops} @${p}`)
    near(Number(v), model.responseAt(stops, p, 'STEP', 'STEADY').steady, `step steady ${c.stops} @${p}`)
  }
  // The editor's "feel the stops" walks the same crossings as the mapper.
  let level = null
  for (const p of sequence) {
    const [, crossed, pressed] = lines[at++].split(' ')
    const next = model.advanceLevel(stops, p, level ?? 0)
    const expected = level === null || next === level ? [-1, 1] : next > level ? [next - 1, 1] : [next, 0]
    level = next
    assert.deepEqual([Number(crossed), Number(pressed)], expected, `crossing ${c.stops} @${p}`)
  }
}
const PHASES = ['released', 'deciding', 'skipping', 'engaged', 'releasing']
const quickSeen = new Set()
for (const c of quickCases) {
  const stops = model.parseStops(c.stops)
  timelines.forEach((timeline, t) => {
    const tracker = new model.TriggerTracker()
    timeline.forEach(([pull, ms], i) => {
      const [tag, scale, weight, crossed, pressed, phase] = lines[at++].split(' ')
      assert.equal(tag, 'K', 'quick line')
      const r = tracker.update(stops, pull, c.blend, 'KEEP', ms / 1000, c.quick)
      const where = `quick ${c.stops} ${c.blend} timeline ${t} poll ${i} (pull ${pull})`
      assert.equal(PHASES[Number(phase)], r.phase, `${where}: phase`)
      near(Number(scale), r.speed, `${where}: speed`)
      near(Number(weight), r.weight, `${where}: weight`)
      assert.deepEqual([Number(crossed), Number(pressed)], r.crossed < 0 ? [-1, 1] : [r.crossed, r.pressed ? 1 : 0], `${where}: haptic`)
      quickSeen.add(r.phase)
    })
  })
}
assert.deepEqual([...quickSeen].sort(), [...PHASES].sort(), 'the timelines reach every phase')
for (const line of lines.slice(at)) assert.equal(line, 'BAD 1', 'mapper rejects what the editor rejects')
fs.rmSync(work, { recursive: true, force: true })
console.log('gyro trigger scale: editor and mapper agree')
