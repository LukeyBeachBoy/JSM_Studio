//! A disposable controller view; source profiles keep every controller's inputs.
use serde_json::Value;

pub fn model(device: &Value) -> String {
    if device["type"].as_i64() == Some(5) && device["vid"].as_i64() == Some(0x054c) && device["pid"].as_i64() == Some(0x0df2) { return "type-5-edge".into(); }
    format!("type-{}", device["type"].as_i64().unwrap_or(0))
}
pub fn target(device: &Value) -> String {
    device["controllerId"].as_str().filter(|id| !id.is_empty()).map(str::to_owned).unwrap_or_else(|| model(device))
}
pub fn translate(key: &str, left: bool) -> String {
    fn token(t: &str, left: bool) -> String {
        let side = if left { "LEFT_" } else { "RIGHT_" };
        if t == format!("{side}TOUCHPAD_CLICK_THRESHOLD") {return t.into();}
        if t == format!("{side}GRID_REQUIRES_CLICK") {return "TOUCHPAD_GRID_REQUIRES_CLICK".into();}
        if let Some(rest) = t.strip_prefix(side) { if rest.starts_with("TOUCH") || rest.starts_with("GRID_") {return rest.into();} }
        let grid = if left {"LT"} else {"RT"};
        if let Some(n) = t.strip_prefix(grid) { if !n.is_empty() && n.chars().all(|c|c.is_ascii_digit()) {return format!("T{n}");} }
        if t == if left {"MISC3"} else {"MISC2"} {return "CAPTURE".into();}
        if left && t == "MISC4" {return "TOUCH".into();}
        t.into()
    }
    let mut out=String::new(); let mut word=String::new();
    for c in key.chars().chain(std::iter::once('\0')) {
        if c.is_ascii_uppercase() || c.is_ascii_digit() || c=='_' {word.push(c);} else {out.push_str(&token(&word,left));word.clear();if c!='\0' {out.push(c);}}
    } out
}
pub fn project(text: &str, model: &str) -> String {
    if let Some((base_model, _)) = model.split_once("-device-") {
        let pad_prefix = format!("# @controller-pad {model} ");
        let inherited_source = if let Some(side) = text.lines().filter_map(|line| line.trim().strip_prefix(&pad_prefix)).last() {
            format!("{text}\n# @controller-pad {base_model} {side}")
        } else { text.to_owned() };
        let inherited = project(&inherited_source, base_model);
        let prefix = format!("# @controller {model} ");
        let device_rows = text.lines().filter_map(|line| line.trim().strip_prefix(&prefix))
            .map(|value| format!("# @controller {base_model} {value}")).collect::<Vec<_>>().join("\n");
        return project(&format!("{inherited}\n{device_rows}"), base_model);
    }
    let prefix = format!("# @controller {model} ");
    let pad_prefix = format!("# @controller-pad {model} ");
    let left = text.lines().filter_map(|line| line.trim().strip_prefix(&pad_prefix)).last()==Some("left");
    let force_pad = text.lines().any(|line|line.trim().starts_with(&pad_prefix));
    let single = ["type-4","type-5","type-5-edge"].contains(&model);
    let mut base=Vec::new();let mut overrides=Vec::new();let mut layers=Vec::<Value>::new();
    for line in text.lines() {
        if let Some(value)=line.trim().strip_prefix(&prefix) {overrides.push(value.to_string());}
        else if line.trim().starts_with(&pad_prefix) || !line.trim().starts_with("# @controller") {base.push(line.to_string());}
    }
    let keys:Vec<_>=base.iter().filter(|l|!l.trim().starts_with('#')).filter_map(|l|l.split_once('=').map(|(k,_)|k.trim().to_string())).collect();
    let mut additions=Vec::new();
    if single {for line in &base {if line.trim().starts_with('#') {continue;} if let Some((key,value))=line.split_once('=') {let mapped=translate(key.trim(),left);if mapped!=key.trim() && (force_pad || !keys.contains(&mapped)) {additions.push(format!("{mapped} = {value}"));}}}}
    let mut result=Vec::new();
    for (line, variant) in base.iter().map(|l|(l,false)).chain(overrides.iter().map(|l|(l,true))) {
        if let Some(json)=line.trim().strip_prefix("# @layer ") {
            if let Ok(mut layer)=serde_json::from_str::<Value>(json) {
                if single && !variant {
                    if let Some(values)=layer["overrides"].as_object_mut() {*values=values.iter().map(|(k,v)|(translate(k,left),v.clone())).collect();}
                    for key in ["trigger","applyTrigger","removeTrigger"] {if let Some(v)=layer[key].as_str() {layer[key]=Value::String(translate(v,left));}}
                }
                if let Some(id)=layer["id"].as_str() { if let Some(index)=layers.iter().position(|old|old["id"].as_str()==Some(id)) {layers[index]=layer;} else {layers.push(layer);} }
            }
        } else if variant && line.trim().starts_with("# @layer-order ") {
            continue;
        } else if single && !variant && line.trim().starts_with("# @layer-action ") {
            if let Some((key,value))=line.split_once('=') {result.push(format!("# @layer-action {} = {value}",translate(key.trim().trim_start_matches("# @layer-action "),left)));}
        } else {result.push(line.clone());}
    }
    // Runtime model rows must not override composed layer assignments later.
    result.extend(additions);
    // A removed chord falls through to the next active binding. A deliberate
    // NONE remains in the projection and suppresses the button instead.
    let chord = |line: &str| {
        let (key, value) = line.split('#').next()?.split_once('=')?;
        key.contains(',').then(|| (key.split_whitespace().collect::<String>().to_uppercase(), value.trim() == "NO_CHORD"))
    };
    // A device can reorder inherited layers without copying their bindings.
    if let Some(order) = overrides.iter().rev().find_map(|s| s.trim().strip_prefix("# @layer-order ")) {
        let ids: Vec<_> = order.split_whitespace().collect();
        layers.sort_by_key(|layer| ids.iter().position(|id| Some(*id) == layer["id"].as_str()).unwrap_or(ids.len()));
    }
    for line in overrides.iter().filter(|l| !l.starts_with("# @layer ") && !l.starts_with("# @layer-order ")) {
        if let Some((removed, true)) = chord(line) {
            result.retain(|previous| chord(previous).map_or(true, |(key, _)| key != removed));
        } else {
            result.push(line.clone());
        }
    }
    for layer in layers.iter().filter(|l|l["deleted"].as_bool()!=Some(true)) {result.push(format!("# @layer {layer}"));}
    // "# @layer-action-removed X = toggle id": this controller drops a switch the
    // shared layout has (the editor writes it when one is removed or replaced).
    let action_key = |rest: &str| rest.split_once('=').map(|(input, value)| format!("{}={}", input.trim().to_uppercase(), value.trim()));
    let removed: Vec<String> = overrides.iter().filter_map(|l| l.trim().strip_prefix("# @layer-action-removed ")).filter_map(action_key).collect();
    result.retain(|line| {
        let line = line.trim();
        if line.starts_with("# @layer-action-removed ") { return false; }
        line.strip_prefix("# @layer-action ").and_then(action_key).map_or(true, |key| !removed.contains(&key))
    });
    result.join("\n")
}
#[cfg(test)] mod tests {use super::*;
#[test] fn device_order_keeps_inherited_layers_and_other_devices_intact() {
    let source = r#"# @layer {"id":"a","name":"Travel"}
# @layer {"id":"b","name":"Map"}
# @controller type-24-device-0000000000000001 # @layer-order b a"#;
    let device = project(source, "type-24-device-0000000000000001");
    assert!(device.find("Map").unwrap() < device.find("Travel").unwrap());
    assert!(!device.contains("@layer-order"));
    let parent = project(source, "type-24");
    assert!(parent.find("Travel").unwrap() < parent.find("Map").unwrap());
}
#[test] fn removing_a_chord_skips_only_that_condition_on_that_device() {
    let device = "type-24-device-0000000000000001";
    let text = format!("L,RSR = X_A\n# @controller type-24 TOUCH,RSR = X_RT\n# @controller {device} RSR = X_RT\n# @controller {device} TOUCH,RSR = NO_CHORD");
    let view = project(&text, device);
    assert!(!view.contains("TOUCH,RSR"));
    assert!(view.contains("L,RSR = X_A"));
    assert!(view.lines().any(|line| line == "RSR = X_RT"));
    assert!(project(&text, "type-24").contains("TOUCH,RSR = X_RT"));
    let rebound = project(&format!("{text}\n# @controller {device} TOUCH,RSR = NONE"), device);
    assert!(rebound.contains("TOUCH,RSR = NONE"));
    assert!(!rebound.contains("NO_CHORD"));
}
#[test] fn identical_controllers_keep_separate_gyro_and_layers() {
 let a="type-24-device-0000000000000001"; let b="type-24-device-0000000000000002";
 let text=format!("GYRO_SENS = 2\nS = SPACE\n# @controller type-24 S = ENTER\n# @controller {b} GYRO_SENS = 0\n# @controller {b} # @layer {{\"id\":\"drive\",\"name\":\"Driving\",\"overrides\":{{\"S\":\"J\"}}}}");
 let first=project(&text,a); let second=project(&text,b);
 assert!(!first.contains("GYRO_SENS = 0")); assert!(first.contains("S = ENTER")); assert!(!first.contains("Driving"));
 assert!(second.contains("GYRO_SENS = 0")); assert!(second.contains("Driving"));
 assert_eq!(target(&serde_json::json!({"type":24,"handle":99,"controllerId":b})),b);
}
#[test] fn variants_and_pad_fallback_preserve_source() {
 let text="RIGHT_TOUCHPAD_MODE = MOUSE\nRT1 = J\nLT1 = K\nS = SPACE\n# @controller type-5 S = ENTER\n# @controller type-24 S = F";
 let ds=project(text,"type-5");assert!(ds.contains("TOUCHPAD_MODE =  MOUSE"));assert!(ds.ends_with("S = ENTER"));assert!(ds.contains("T1 =  J"));
 let steam=project(text,"type-24");assert!(steam.ends_with("S = F"));assert!(!steam.contains("T1 =  J"));
 assert_eq!(translate("MISC3,LT2",true),"CAPTURE,T2");
}
#[test] fn a_controller_can_drop_a_shared_layer_switch() {
 let text="RSR = LMOUSE\n# @layer-action !MISC6,RSR = toggle drive\n# @controller type-24 # @layer-action-removed !MISC6,RSR = toggle drive\n# @controller type-24 # @layer-action !MISC6,RSR = remove drive";
 let steam=project(text,"type-24");
 assert!(!steam.contains("= toggle drive")); assert!(steam.contains("# @layer-action !MISC6,RSR = remove drive")); assert!(!steam.contains("layer-action-removed"));
 assert!(project(text,"type-5").contains("toggle drive"));
}
}
