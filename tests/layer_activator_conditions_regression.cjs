// Layer switches that only count while another input is held or let go
// (`# @layer-action !MISC6,RSR = toggle driving`: R4 switches Driving only
// while the left grip is let go). The layer worker already reads the chord
// form (services/global_chords.rs layer_pressed); this checks the editor:
// utils/layers.ts parses it, lists it on R4 (not on nothing), keeps it when
// R4's other switches are rewritten, and writes what the Switch layer
// picker's "Only while" produces.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const gui = path.join(__dirname, '..', 'JSM_GUI/jsm_gui_tauri')
const ts = require(path.join(gui, 'node_modules/typescript'))
const cache = new Map()
function load(file) {
  if (cache.has(file)) return cache.get(file).exports
  const loaded = { exports: {} }; cache.set(file, loaded)
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText
  new Function('module', 'exports', 'require', js)(loaded, loaded.exports, name => {
    if (!name.startsWith('.')) return require(require.resolve(name, { paths: [gui] }))
    const base = path.resolve(path.dirname(file), name)
    for (const ext of ['.ts', '.tsx', '/index.ts']) if (fs.existsSync(base + ext)) return load(base + ext)
    throw new Error(`cannot resolve ${name} from ${file}`)
  })
  return loaded.exports
}
const layers = load(path.join(gui, 'src/utils/layers.ts'))

// ---- Parsing and writing an activator.
assert.deepEqual(layers.parseActivator('RSR'), { target: 'RSR', release: false, conditions: [] })
assert.deepEqual(layers.parseActivator('!RSR'), { target: 'RSR', release: true, conditions: [] }, '"!" on the button: acts on let go')
assert.deepEqual(layers.parseActivator('!MISC6,RSR'), { target: 'RSR', release: false, conditions: [{ input: 'MISC6', released: true }] }, '"!" on a condition: that input not held')
assert.deepEqual(layers.parseActivator('LSL,!RSR'), { target: 'RSR', release: true, conditions: [{ input: 'LSL', released: false }] })
assert.equal(layers.activatorInput('RSR', false, [{ input: 'MISC6', released: true }]), '!MISC6,RSR')
assert.equal(layers.activatorInput('RSR', true, []), '!RSR')
assert.equal(layers.withActivatorRelease('!MISC6,RSR', true), '!MISC6,!RSR', 'Let go keeps the condition')
assert.equal(layers.withActivatorTarget('!MISC6,RSR', 'LSL'), '!MISC6,LSL', 'a new button keeps the condition')
assert.equal(layers.activatorTarget('!MISC6,RSR'), 'RSR')
assert.equal(layers.activatorReleased('!MISC6,RSR'), false, 'a released condition is not a let-go switch')
assert.equal(layers.describeConditions([{ input: 'MISC6', released: true }], name => (name === 'MISC6' ? 'Left grip' : name)), 'Left grip not held')

// ---- A profile with the switch: R4 lists it; the left grip does not.
const layer = JSON.stringify({ id: 'driving', name: 'Driving', overrides: { L: 'NONE', LSL: 'X_LB' } })
const profile = `RSR = LMOUSE\n!MISC6,RSR = NONE\n# @layer ${layer}\n# @layer-action !MISC6,RSR = toggle driving\n# @layer-action LSL = hold driving\n`
const actions = layers.readLayerActions(profile)
assert.deepEqual(actions.map(action => action.input).sort(), ['!MISC6,RSR', 'LSL'])
assert.deepEqual(layers.actionsOnInput(actions, 'RSR').map(action => action.input), ['!MISC6,RSR'], 'the switch shows on R4')
assert.deepEqual(layers.actionsOnInput(actions, 'MISC6'), [], 'not on the condition input')
assert.match(layers.describeAction(actions.find(action => action.input === '!MISC6,RSR'), layers.readLayers(profile), name => (name === 'MISC6' ? 'Left grip' : name)), /Left grip not held/)

// ---- Rewriting R4's switches replaces the combined one rather than doubling it.
const rewritten = layers.setLayerActions(profile, 'RSR', [{ input: 'RSR', verb: 'toggle', layerId: 'driving' }])
const after = layers.readLayerActions(rewritten)
assert.deepEqual(after.map(action => action.input).sort(), ['LSL', 'RSR'], 'R4 now switches on its own; L4 kept')
const back = layers.setLayerActions(rewritten, 'RSR', [{ input: layers.activatorInput('RSR', false, [{ input: 'MISC6', released: true }]), verb: 'toggle', layerId: 'driving' }])
assert.match(back, /^# @layer-action !MISC6,RSR = toggle driving$/m, 'the picker writes the chord form the layer worker reads')
assert.match(back, /^!MISC6,RSR = NONE$/m, 'the binding line is untouched')

// ---- The left grip knows it changes R4, and that it does so while let go
// (Layout's "Changes R4 · while not held", and the grip sheet's row).
const gripUses = layers.inputUsage(profile, 'MISC6', layers.readLayers(profile)).filter(use => use.kind === 'shift')
assert.deepEqual(gripUses.map(use => [use.target, use.released]), [['RSR', true]])
assert.equal(layers.isControllerInput('RSR'), true)
assert.equal(layers.inputUsage(profile, 'RSR', layers.readLayers(profile)).some(use => use.kind === 'shift'), false, 'R4 changes nothing itself')

// ---- The Layers page's own summary.
const activation = layers.modeActivation(actions, 'driving', name => name)
assert.ok(activation.primary, 'Driving has a switch')
{
  // Per-layer switches: R4 turns Driving on from Default and off from inside it.
  const nl = String.fromCharCode(10)
  const base = '# @layer {"id":"driving","name":"Driving","overrides":{}}' + nl
  const text = base + '# @layer-action !MISC6,RSR = apply driving in default' + nl + '# @layer-action !MISC6,RSR = remove driving in driving' + nl + '# @layer-action !MISC6,RSR = toggle driving in nowhere' + nl
  const found = layers.readLayerActions(text)
  assert.deepEqual(found.map(a => `${a.verb}:${a.scope}`), ['apply:default', 'remove:driving'], 'a scope must name Default or a layer')
  assert.deepEqual(found.filter(a => layers.actionWorksIn(a, undefined)).map(a => a.verb), ['apply'], 'Default shows only its own')
  assert.deepEqual(found.filter(a => layers.actionWorksIn(a, 'driving')).map(a => a.verb), ['remove'], 'Driving shows only its own')
  const written = layers.writeLayers(text, layers.readLayers(text), found)
  assert.match(written, /= apply driving in default/)
  assert.match(written, /= remove driving in driving/)
  assert.ok(!layers.sameLayerAction(found[0], { ...found[0], scope: undefined }), 'scope is part of a switch')
  assert.match(layers.describeAction(found[1], layers.readLayers(text)), /in Driving only$/)
}
console.log('layer activator conditions: ok')
