// Virtual gamepad trigger output (LEFT_ / RIGHT_TRIGGER_ANTIDEADZONE): the
// editor's model (utils/triggerOutput.ts) must send what the mapper sends
// (include/TriggerOutput.h), and the rule itself must hold: released is 0, the
// lightest touch jumps past the game's dead zone, full pull is full, and the
// output keeps rising with the pull (the trigger stays analog).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = path.join(__dirname, '..')
const gui = path.join(root, 'JSM_GUI/jsm_gui_tauri')
const ts = require(path.join(gui, 'node_modules/typescript'))
const source = fs.readFileSync(path.join(gui, 'src/utils/triggerOutput.ts'), 'utf8')
const loaded = { exports: {} }
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(loaded, loaded.exports)
const { gameTriggerValue, antiDeadzoneKey } = loaded.exports
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-3, `${label}: ${a} != ${b}`)

// ---- The rule.
for (const pull of [0, 0.5, 25, 50, 100]) near(gameTriggerValue(pull, 0), pull, `off: ${pull}% goes through untouched`)
near(gameTriggerValue(0, 30), 0, 'released sends 0')
near(gameTriggerValue(0.9, 30), 0, 'below the touch threshold sends 0 (no creep from sensor noise)')
near(gameTriggerValue(1, 30), 30.7, 'the lightest touch jumps past the dead zone')
near(gameTriggerValue(50, 30), 65, 'half pull maps onto the rest of the travel')
near(gameTriggerValue(100, 30), 100, 'a full pull is still full')
near(gameTriggerValue(1, 200), 95.05, 'capped at 95')
near(gameTriggerValue(-5, 30), 0, 'clamped below')
near(gameTriggerValue(150, 30), 100, 'clamped above')
near(gameTriggerValue(NaN, 30), 0, 'not a number sends 0')
near(gameTriggerValue(40, NaN), 40, 'a bad setting sends the pull as it is')
let last = -1
for (let pull = 1; pull <= 100; pull += 0.5) {
  const out = gameTriggerValue(pull, 30)
  assert.ok(out > last, `still analog: rises at ${pull}%`)
  last = out
}
assert.equal(antiDeadzoneKey('left'), 'LEFT_TRIGGER_ANTIDEADZONE')
assert.equal(antiDeadzoneKey('right'), 'RIGHT_TRIGGER_ANTIDEADZONE')

// ---- Same numbers as the mapper.
const vcvars = 'C:/Program Files (x86)/Microsoft Visual Studio/2022/BuildTools/VC/Auxiliary/Build/vcvars64.bat'
if (!fs.existsSync(vcvars)) {
  console.log('trigger output: rule checked; C++ parity skipped (no MSVC build tools)')
  process.exit(0)
}
const include = path.join(root, 'JoyShockMapper/JoyShockMapper/include').replace(/\\/g, '/')
const pulls = [-5, 0, 0.5, 0.99, 1, 2, 10, 33.3, 50, 77.7, 99, 100, 120]
const settings = [0, -3, 5, 12.5, 30, 60, 95, 120]
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-output-tests-'))
const cpp = path.join(work, 'test.cpp'), exe = path.join(work, 'test.exe'), bat = path.join(work, 'build.bat')
fs.writeFileSync(cpp, `
#include <iostream>
#include <iomanip>
#include "${include}/TriggerOutput.h"
int main() {
  std::cout << std::fixed << std::setprecision(4);
  for (float a : { ${settings.map(v => `float(${v})`).join(', ')} })
    for (float p : { ${pulls.map(v => `float(${v})`).join(', ')} })
      std::cout << trigger_output::gameValue(p / 100.f, a / 100.f) * 100.f << "\\n";
}
`)
fs.writeFileSync(bat, `@echo off\r\ncall "${vcvars}" >nul\r\ncl /nologo /EHsc /std:c++17 "${cpp}" /Fe:"${exe}"\r\n`)
const build = spawnSync('cmd.exe', ['/d', '/c', bat], { cwd: work, encoding: 'utf8' })
assert.equal(build.status, 0, build.stdout + build.stderr)
const run = spawnSync(exe, { encoding: 'utf8', timeout: 30000 })
assert.equal(run.status, 0, run.stderr)
const lines = run.stdout.trim().split(/\r?\n/)
let at = 0
for (const a of settings) for (const p of pulls) near(Number(lines[at++]), gameTriggerValue(p, a), `anti-dead zone ${a}% @ ${p}%`)
fs.rmSync(work, { recursive: true, force: true })
console.log('trigger output: editor and mapper agree')
