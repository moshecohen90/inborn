//! Where the at-rest secrets come from.
//!
//! Production: the OS keychain (macOS login Keychain, Windows Credential Manager). A keychain item's ACL
//! names the code identity that created it, so an unsigned rebuild is a stranger to the item and macOS
//! asks for the login password — which is why an agent cannot QA a freshly built desktop app unattended.
//! QA builds (`--features qa`, and only when `INBORN_QA_KEY_FILE` names a file) read the same secrets from
//! that file instead and never touch the keychain at all. The feature is off in every shipped build, so
//! there is no file path in production.

#[cfg(feature = "qa")]
use std::collections::BTreeMap;

/// Where a QA build keeps the chat database and the licence files: beside its key file, never in the shared
/// app data dir. Two different keys over one `inborn.db` would wipe each other's chats on every run. The model
/// vault stays shared — a QA run should not have to copy half a gigabyte of GGUF.
pub fn data_dir_override() -> Option<std::path::PathBuf> {
  #[cfg(feature = "qa")]
  {
    if let Some(dir) = std::env::var_os("INBORN_QA_DATA_DIR") {
      return Some(std::path::PathBuf::from(dir));
    }
    if let Some(file) = std::env::var_os("INBORN_QA_KEY_FILE") {
      return std::path::Path::new(&file).parent().map(|p| p.to_path_buf());
    }
  }
  None
}

fn random_hex(bytes: usize) -> String {
  (0..bytes).map(|_| format!("{:02x}", rand::random::<u8>())).collect()
}

/// `bytes * 2` hex characters for `account`, created on first use and stable afterwards.
pub fn hex(service: &str, account: &str, bytes: usize) -> Result<String, String> {
  match get(service, account)? {
    Some(existing) if existing.len() == bytes * 2 => Ok(existing),
    _ => {
      let hex = random_hex(bytes);
      set(service, account, &hex)?;
      Ok(hex)
    }
  }
}

pub fn get(service: &str, account: &str) -> Result<Option<String>, String> {
  #[cfg(feature = "qa")]
  if let Some(path) = std::env::var_os("INBORN_QA_KEY_FILE") {
    return Ok(qa_read(std::path::Path::new(&path)).remove(account));
  }
  match keyring::Entry::new(service, account).and_then(|entry| entry.get_password()) {
    Ok(secret) => Ok(Some(secret)),
    Err(keyring::Error::NoEntry) => Ok(None),
    Err(e) => Err(e.to_string()),
  }
}

pub fn set(service: &str, account: &str, secret: &str) -> Result<(), String> {
  #[cfg(feature = "qa")]
  if let Some(path) = std::env::var_os("INBORN_QA_KEY_FILE") {
    return qa_change(std::path::Path::new(&path), account, Some(secret));
  }
  keyring::Entry::new(service, account).and_then(|entry| entry.set_password(secret)).map_err(|e| e.to_string())
}

/// Forgetting what was never there is not a failure.
pub fn forget(service: &str, account: &str) -> Result<(), String> {
  #[cfg(feature = "qa")]
  if let Some(path) = std::env::var_os("INBORN_QA_KEY_FILE") {
    return qa_change(std::path::Path::new(&path), account, None);
  }
  match keyring::Entry::new(service, account).and_then(|entry| entry.delete_credential()) {
    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
    Err(e) => Err(e.to_string()),
  }
}

#[cfg(feature = "qa")]
fn qa_read(path: &std::path::Path) -> BTreeMap<String, String> {
  std::fs::read(path).ok().and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
}

#[cfg(feature = "qa")]
fn qa_change(path: &std::path::Path, account: &str, secret: Option<&str>) -> Result<(), String> {
  let mut map = qa_read(path);
  match secret {
    Some(secret) => map.insert(account.to_string(), secret.to_string()),
    None => map.remove(account),
  };
  if let Some(dir) = path.parent() {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
  }
  std::fs::write(path, serde_json::to_vec_pretty(&map).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
  #[cfg(unix)]
  {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
  }
  Ok(())
}

#[cfg(test)]
mod tests {
  #[test]
  fn random_hex_has_two_characters_per_byte() {
    assert_eq!(super::random_hex(32).len(), 64);
    assert_eq!(super::random_hex(16).len(), 32);
    assert!(super::random_hex(8).chars().all(|c| c.is_ascii_hexdigit()));
  }

  #[cfg(feature = "qa")]
  #[test]
  fn qa_key_file_keeps_a_secret_until_it_is_forgotten() {
    let path = std::env::temp_dir().join(format!("inborn-qa-key-{}.json", std::process::id()));
    let _ = std::fs::remove_file(&path);
    std::env::set_var("INBORN_QA_KEY_FILE", &path);
    let hex = |account| super::hex("unused", account, 32).unwrap();
    let first = hex("chat-db-key");
    let other = hex("licence-cache-key");
    assert_eq!(first, hex("chat-db-key"));
    assert_ne!(first, other);
    assert_eq!(first.len(), 64);

    super::forget("unused", "chat-db-key").unwrap();
    super::forget("unused", "never-made").unwrap();
    assert_eq!(super::get("unused", "chat-db-key").unwrap(), None);
    assert_ne!(first, hex("chat-db-key"), "a wiped key must never come back");
    assert_eq!(other, hex("licence-cache-key"));
    std::env::remove_var("INBORN_QA_KEY_FILE");
    let _ = std::fs::remove_file(&path);
  }
}
