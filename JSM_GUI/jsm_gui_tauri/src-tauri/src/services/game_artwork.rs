//! Local artwork belongs to the game, independent of mapping files and slots.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{ErrorKind, Read},
    path::PathBuf,
};
use tauri::AppHandle;

const LIMIT: usize = 12 * 1024 * 1024;
const TOO_LARGE: &str = "Choose an image up to 12 MB.";
const INVALID: &str = "Choose a JPEG, PNG or WebP image.";

#[derive(Deserialize, Serialize, Debug)]
pub struct Artwork {
    image: String,
    x: u8,
    y: u8,
}

fn filename(key: &str) -> String {
    format!(
        "{:x}.json",
        Sha256::digest(key.trim().to_lowercase().as_bytes())
    )
}

fn path(app: &AppHandle, key: &str) -> Result<PathBuf, String> {
    Ok(crate::runtime::app_data_dir(app)?
        .join("game-artwork")
        .join(filename(key)))
}

fn mime(bytes: &[u8]) -> Result<&'static str, String> {
    if bytes.len() > LIMIT {
        return Err(TOO_LARGE.into());
    }
    if bytes.starts_with(b"\xff\xd8\xff") {
        return Ok("image/jpeg");
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Ok("image/png");
    }
    if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        return Ok("image/webp");
    }
    Err(INVALID.into())
}

fn validate(art: &Artwork) -> Result<(), String> {
    if art.x > 100 || art.y > 100 {
        return Err("Invalid artwork position.".into());
    }
    let (header, data) = art.image.split_once(',').ok_or(INVALID)?;
    if data.len() > LIMIT * 4 / 3 {
        return Err(TOO_LARGE.into());
    }
    let bytes = STANDARD.decode(data).map_err(|_| INVALID)?;
    if header != format!("data:{};base64", mime(&bytes)?) {
        return Err(INVALID.into());
    }
    Ok(())
}

#[tauri::command]
pub async fn pick_game_artwork() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    let selection = tauri::async_runtime::spawn_blocking(super::app_icon::pick_artwork)
        .await
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "windows"))]
    let selection: Option<String> = None;
    let Some(file) = selection else {
        return Ok(None);
    };
    let mut bytes = Vec::new();
    fs::File::open(file)
        .and_then(|f| f.take((LIMIT + 1) as u64).read_to_end(&mut bytes))
        .map_err(|_| "Could not read the selected image.")?;
    Ok(Some(format!(
        "data:{};base64,{}",
        mime(&bytes)?,
        STANDARD.encode(bytes)
    )))
}

#[tauri::command]
pub async fn load_game_artwork(app: AppHandle, key: String) -> Result<Option<Artwork>, String> {
    let file = match fs::File::open(path(&app, &key)?) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        result => result.map_err(|e| e.to_string())?,
    };
    let art = serde_json::from_reader(file.take((LIMIT * 4 / 3 + 1024) as u64))
        .map_err(|e| e.to_string())?;
    validate(&art)?;
    Ok(Some(art))
}

#[tauri::command]
pub async fn save_game_artwork(
    app: AppHandle,
    key: String,
    art: Option<Artwork>,
) -> Result<(), String> {
    let file = path(&app, &key)?;
    if let Some(art) = art {
        validate(&art)?;
        crate::runtime::write_file_atomically(
            file,
            serde_json::to_vec(&art).map_err(|e| e.to_string())?,
        )
    } else {
        match fs::remove_file(file) {
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
            result => result.map_err(|e| e.to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_game_identity_and_safe_filenames() {
        assert_eq!(filename("profile:GTA VI"), filename("profile:gta vi"));
        assert_ne!(filename("profile:GTA VI"), filename("profile:GTA V"));
        assert_eq!(
            std::path::Path::new(&filename("exe:../../file"))
                .components()
                .count(),
            1
        );
    }
    #[test]
    fn restrict_artwork_to_local_raster_images() {
        let mut art = Artwork {
            image: "data:image/jpeg;base64,/9j/".into(),
            x: 50,
            y: 0,
        };
        assert!(validate(&art).is_ok());
        art.x = 101;
        assert!(validate(&art).is_err());
        art.x = 50;
        for value in [
            "data:image/png;base64,/9j/",
            "data:image/svg+xml;base64,PHN2Zz4=",
            "https://example.org",
        ] {
            art.image = value.into();
            assert!(validate(&art).is_err());
        }
        assert!(mime(&vec![0; LIMIT + 1]).is_err());
    }
}
