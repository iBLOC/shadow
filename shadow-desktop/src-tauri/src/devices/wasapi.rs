//! **Windows 的音频设备枚举** —— WASAPI（`IMMDeviceEnumerator`）。
//!
//! ## 为什么是 WASAPI 而不是别的
//!
//! · **它是系统真源** —— 设备名与 endpoint id 都来自系统本身
//!   ⇒ ⇒ 与浏览器那一侧的 Chromium 设备名**同一台机器同一个名字**
//!   ⇒ ⇒ 名字映射（前端那一侧）才有可能成立。
//! · **它是会议那条线的地基** —— 「录系统声音」＝ WASAPI 的
//!   `eRender` ＋ **loopback** ⇒ ⇒ 输出设备这一格天然归它。
//! · **零新增依赖** —— `windows` 本来就是本仓的直接依赖（0.61），
//!   这里只**加特性**（`Win32_Devices_FunctionDiscovery`／
//!   `Win32_UI_Shell_PropertiesSystem`／
//!   `Win32_System_Com_StructuredStorage`）—— 三个都是**既有依赖的
//!   特性**，不是新 crate ⇒ ⇒ 许可面**零变化**（MIT OR Apache-2.0）。
//!
//! ## 枚举哪些
//!
//! · **eCapture**（麦克风）＋ **eRender**（扬声器）—— 两个方向都枚举。
//! · **状态掩码是「全部」**（active＋disabled＋unplugged＋notpresent）
//!   ⇒ ⇒ **拔掉的设备也在列表里**（带 `unplugged` 状态）——
//!   界面才能说「你选的那台现在不在」；而「一个都没枚举到」是另一件事
//!   （那是枚举失败 ⇒ ⇒ 报错码，不许写成空列表）。

use super::{state_bits, AudioDeviceInfo, DeviceError, KIND_MICROPHONE, KIND_SPEAKER};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Media::Audio::{
    eCapture, eRender, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
    COINIT_MULTITHREADED, STGM_READ,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;

/// **状态掩码：全部四种状态位** —— 拔掉的设备也要在列表里（见模块头）。
const STATE_ALL: DEVICE_STATE = DEVICE_STATE(
    state_bits::ACTIVE | state_bits::DISABLED | state_bits::UNPLUGGED | state_bits::NOTPRESENT,
);

/// **枚举本机的麦克风与扬声器**。
pub(super) fn enumerate() -> Result<Vec<AudioDeviceInfo>, DeviceError> {
    // ⚠️ **COM 必须先在本线程初始化** —— Tauri 的命令跑在 tokio 工作线程上
    // ⇒ ⇒ 那些线程**没有** COM apartment ⇒ ⇒ 不初始化就 CoCreateInstance
    // ⇒ ⇒ 直接 CO_E_NOTINITIALIZED（枚举静默返回空 ⇒ ⇒ 界面说「没有设备」
    // ⇒ ⇒ 那是「失败长得像成功」）。同一格 `device_audio.rs` 已经踩过。
    let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    // ⚠️ S_OK / S_FALSE **都**算「这一线程的 COM 现在是起来的」⇒ ⇒ 两种
    // 都要配一次 CoUninitialize；RPC_E_CHANGED_MODE（失败）**不能**配 ——
    // 那时 COM 是这个线程**原来**就有的，不是我们起的。
    let we_initialized = hr.is_ok();

    let outcome = (|| -> Result<Vec<AudioDeviceInfo>, DeviceError> {
        unsafe {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| {
                    DeviceError::EnumerateFailed(format!("MMDeviceEnumerator: {e}"))
                })?;

            // ⚠️ **默认设备要按方向各问一次** —— 「默认麦克风」与
            //    「默认扬声器」是**两个**端点（角色 eConsole）。
            let default_capture = default_endpoint_id(&enumerator, eCapture);
            let default_render = default_endpoint_id(&enumerator, eRender);

            let mut out: Vec<AudioDeviceInfo> = Vec::new();
            collect(
                &enumerator,
                eCapture,
                KIND_MICROPHONE,
                default_capture.as_deref(),
                &mut out,
            )?;
            collect(
                &enumerator,
                eRender,
                KIND_SPEAKER,
                default_render.as_deref(),
                &mut out,
            )?;
            Ok(out)
        }
    })();

    if we_initialized {
        unsafe { CoUninitialize() };
    }
    outcome
}

/// **某一方向的默认端点 id**（读不到就是「没有默认」—— 不是「没有设备」）。
unsafe fn default_endpoint_id(
    enumerator: &IMMDeviceEnumerator,
    flow: windows::Win32::Media::Audio::EDataFlow,
) -> Option<String> {
    use windows::Win32::Media::Audio::eConsole;
    enumerator
        .GetDefaultAudioEndpoint(flow, eConsole)
        .ok()
        .and_then(|device| device.GetId().ok())
        .map(|id| id.to_string().ok())
        .flatten()
}

/// **把一个方向上的端点收进列表**。
unsafe fn collect(
    enumerator: &IMMDeviceEnumerator,
    flow: windows::Win32::Media::Audio::EDataFlow,
    kind: &str,
    default_endpoint_id: Option<&str>,
    out: &mut Vec<AudioDeviceInfo>,
) -> Result<(), DeviceError> {
    let collection = enumerator
        .EnumAudioEndpoints(flow, STATE_ALL)
        .map_err(|e| DeviceError::EnumerateFailed(format!("EnumAudioEndpoints: {e}")))?;
    let count = collection
        .GetCount()
        .map_err(|e| DeviceError::EnumerateFailed(format!("GetCount: {e}")))?;

    for index in 0..count {
        // ⚠️ **单台设备读不出来不许中断整轮枚举** —— 一台坏设备不该让
        //    整个列表变成「枚举失败」（那会把「有一台读不出」说成
        //    「一台都没有」）。
        let Ok(device) = collection.Item(index) else {
            continue;
        };
        let endpoint_id = device.GetId().ok().and_then(|id| id.to_string().ok()).unwrap_or_default();
        if endpoint_id.is_empty() {
            continue;
        }
        let label = friendly_name(&device).unwrap_or_else(|| endpoint_id.clone());
        let state = device
            .GetState()
            .map(|s| super::state_name(s.0))
            .unwrap_or("unknown");

        out.push(AudioDeviceInfo {
            device_id: super::short_id(kind, &endpoint_id),
            label,
            kind: kind.to_string(),
            source: "system".to_string(),
            is_default: super::is_default_device(&endpoint_id, default_endpoint_id),
            state: state.to_string(),
            platform_path: Some(endpoint_id),
        });
    }
    Ok(())
}

/// **设备友好名**（`PKEY_Device_FriendlyName`）—— 读不到就退回 endpoint id
/// （**不编一个假名**：界面上的名字要么是系统的，要么是那个 id）。
unsafe fn friendly_name(device: &IMMDevice) -> Option<String> {
    let store: IPropertyStore = device.OpenPropertyStore(STGM_READ).ok()?;
    let prop = store.GetValue(&PKEY_Device_FriendlyName).ok()?;
    let allocated = PropVariantToStringAlloc(&prop).ok()?;
    // ⚠️ `PWSTR::to_string` 是 unsafe 的（它读裸指针）⇒ ⇒ 显式包一层。
    let text = unsafe { allocated.to_string().ok() };
    // ⚠️ `PropVariantToStringAlloc` 走 CoTaskMemAlloc ⇒ ⇒ **必须还**
    //    （同相机那一格 `take_allocated_string` 的做法）。
    unsafe { CoTaskMemFree(Some(allocated.0.cast::<core::ffi::c_void>())) };
    text
}
