//! Signed updates (tauri-plugin-updater). Checking and installing are the only network path of the shell and run
//! only when the user asks for them; the seal shows it (spec §5.1). The webview never reaches the host.

use std::future::Future;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

use crate::shell::Seal;
use crate::strings::t;

pub const UPDATE_HOST: &str = "updates.inbornapp.com";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
  pub available: bool,
  pub current_version: String,
  pub version: Option<String>,
  pub notes: Option<String>,
}

/// The seal is shown open for exactly as long as `work` may use the network.
async fn unsealed<T>(app: &AppHandle, work: impl Future<Output = Result<T, String>>) -> Result<T, String> {
  let seal: State<'_, Seal> = app.state();
  seal.set(Some(&t("desktop.seal.checkingUpdates").replace("{host}", UPDATE_HOST)));
  let result = work.await;
  seal.set(None);
  result
}

async fn check(app: &AppHandle) -> Result<UpdateInfo, String> {
  let result = unsealed(app, async {
    let updater = app.updater().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
  })
  .await;
  let current_version = app.package_info().version.to_string();
  match result {
    Ok(Some(update)) => Ok(UpdateInfo { available: true, current_version, version: Some(update.version), notes: update.body }),
    Ok(None) => Ok(UpdateInfo { available: false, current_version, version: None, notes: None }),
    Err(e) => Err(e),
  }
}

#[tauri::command]
pub async fn updater_check(app: AppHandle) -> Result<UpdateInfo, String> {
  let info = check(&app).await?;
  let _ = app.emit("inborn:update", &info);
  Ok(info)
}

/// Download + install only after the user said yes (the check never installs by itself).
#[tauri::command]
pub async fn updater_install(app: AppHandle) -> Result<(), String> {
  unsealed(&app, async {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
      return Err(t("desktop.update.none"));
    };
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())
  })
  .await?;
  app.restart();
}

fn inform(app: &AppHandle, title: &str, body: String) {
  app.dialog().message(body).title(t(title)).kind(MessageDialogKind::Info).show(|_| {});
}

fn offer(app: &AppHandle, version: &str) {
  let installer = app.clone();
  app
    .dialog()
    .message(t("desktop.update.available").replace("{version}", version))
    .title(t("desktop.update.availableTitle"))
    .kind(MessageDialogKind::Info)
    .buttons(MessageDialogButtons::OkCancelCustom(t("desktop.update.install"), t("desktop.update.later")))
    .show(move |yes| {
      if yes {
        tauri::async_runtime::spawn(async move {
          if let Err(e) = updater_install(installer.clone()).await {
            inform(&installer, "desktop.update.failedTitle", e);
          }
        });
      }
    });
}

pub fn check_from_menu(app: AppHandle) {
  tauri::async_runtime::spawn(async move {
    match check(&app).await {
      Ok(UpdateInfo { version: Some(version), .. }) => offer(&app, &version),
      Ok(_) => inform(&app, "desktop.update.noneTitle", t("desktop.update.none")),
      Err(e) => inform(&app, "desktop.update.failedTitle", e),
    }
  });
}
