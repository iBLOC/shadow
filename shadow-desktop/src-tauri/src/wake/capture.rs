//! **原生麦克风采集** —— WASAPI（Windows）／诚实报不支持（其它平台）。
//!
//! ## 为什么必须走原生（不许走浏览器那一侧）
//!
//! ⚠️ 打包桌面端里 `navigator.mediaDevices.getUserMedia` **恒被拒**
//! （wry 0.55.1 的 `PermissionRequested` 只自动放行剪贴板）⇒ ⇒
//! 浏览器那一侧**连麦克风的门都进不去** ⇒ ⇒ 唤醒采集必须走**原生**。
//!
//! ## 设备选择：与 `shadow.devices.v1` 对齐
//!
//! · 前端那一侧读 `shadow.devices.v1` 里**麦克风那一栏的选择**
//!   （`wasapi_in_*` 或哨兵值 `default`）；
//! · **只落选择，不落枚举**（拔了还写着在＝一句谎）——与设备契约同一条；
//! · **点名用平台原生路径**（WASAPI 的 endpoint id）——那是**现场**，
//!   由前端当场枚举后递给原生；持久化里**没有**它。
//!
//! ⇒ ⇒ 于是这里接的是**两样**：`device_id`（哪个，`default`＝不点名）
//! ＋ `platform_path`（那一台的 endpoint id，可选）。

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};

use super::core::WakeErrorKind;

/// **采集出来的样本** —— 16 kHz 单声道 `f32`（归一化到 −1.0…1.0）。
pub type Samples = Vec<f32>;

/// **采样率** —— 下游 VAD／识别都只认 16 kHz。
pub const SAMPLE_RATE: u32 = 16_000;

/// **采集规格** —— 「采哪一台」。
#[derive(Debug, Clone, Default)]
pub struct CaptureSpec {
    /// **设备 id**（`wasapi_in_*` 或 `default`）。
    pub device_id: String,
    /// **平台原生路径**（WASAPI 的 endpoint id）—— **点名用**。
    pub platform_path: Option<String>,
    /// **共享缓冲的样本上限**（超过丢最旧）。默认 30 秒（唤醒场景只关心
    /// 最近一段）；语音钮那一族（2026-12-21 麦克风刀）会配更长的上限。
    /// ⚠️ 不做成无上限——消费端卡住时内存无限涨＝另一格隐患。
    pub max_buffered_samples: usize,
}

impl CaptureSpec {
    /// 默认上限（30 秒 ＝ 唤醒那一族的既有口径）。
    pub fn with_default_buffer() -> Self {
        Self {
            max_buffered_samples: SAMPLE_RATE as usize * 30,
            ..Default::default()
        }
    }
}

/// **采集句柄** —— 开着一条后台线程，持续把样本塞进共享缓冲。
pub struct MicrophoneCapture {
    stop: Arc<AtomicBool>,
    buffer: Arc<Mutex<Samples>>,
    worker: Option<std::thread::JoinHandle<()>>,
}

impl MicrophoneCapture {
    /// **开麦** —— 起线程、初始化设备、把第一个结果回传。
    ///
    /// ⚠️ **错误必须分类** —— 「没麦克风」与「权限没给」是两件事
    /// ⇒ ⇒ 界面上一个给「去授权」，一个给「换设备／接麦克风」
    /// ⇒ ⇒ 混成一句「麦克风坏了」＝ 用户不知道自己该做什么。
    pub fn open(spec: CaptureSpec) -> Result<Self, WakeErrorKind> {
        let (tx, rx) = mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let buffer = Arc::new(Mutex::new(Samples::new()));

        let worker = {
            let stop = Arc::clone(&stop);
            let buffer = Arc::clone(&buffer);
            std::thread::Builder::new()
                .name("shadow-wake-capture".into())
                .spawn(move || {
                    let outcome = platform::run(&spec, &stop, &buffer);
                    let _ = tx.send(outcome);
                })
                .map_err(|_| WakeErrorKind::CaptureFailed)?
        };

        match rx.recv() {
            Ok(Ok(())) => Ok(Self {
                stop,
                buffer,
                worker: Some(worker),
            }),
            Ok(Err(kind)) => {
                let _ = worker.join();
                Err(kind)
            }
            Err(_) => {
                let _ = worker.join();
                Err(WakeErrorKind::CaptureFailed)
            }
        }
    }

    /// **把攒下的样本取走**（调用方负责消费）。
    pub fn drain(&self) -> Samples {
        let mut guard = self.buffer.lock().unwrap_or_else(|e| e.into_inner());
        std::mem::take(&mut *guard)
    }

    /// **收麦**（停线程）。
    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

impl Drop for MicrophoneCapture {
    fn drop(&mut self) {
        self.stop();
    }
}

// ── Windows ────────────────────────────────────────────────────────────

#[cfg(windows)]
mod platform {
    //! **WASAPI 采集**（共享模式 ＋ 引擎自动重采样）。
    //!
    //! ⚠️ **请求 16 kHz 单声道 16 bit PCM** —— 让 **WASAPI 引擎**做
    //! 声道矩阵与重采样（`AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM`）
    //! ⇒ ⇒ 我们拿到的已经是下游要的格式 ⇒ ⇒ 不必自己写重采样器
    //! ⇒ ⇒ 也就不必赌「重采样器写错了会不会把字念错」。
    //!
    //! ⚠️ **COM 必须在**采集线程**上初始化** —— Tauri 的命令线程没有
    //! COM apartment ⇒ ⇒ 不初始化就 `CoCreateInstance` ⇒ ⇒
    //! 直接 `CO_E_NOTINITIALIZED`（静默失效 ⇒ 界面说「没麦克风」）。

    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;
    use std::time::Duration;

    use windows::Win32::Media::Audio::{
        eCapture, eConsole, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
        WAVEFORMATEX, WAVE_FORMAT_PCM,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    use super::{CaptureSpec, Samples, SAMPLE_RATE};
    use crate::wake::core::WakeErrorKind;

    /// **缓冲区最多留多少样本**（30 秒）—— 防止消费端卡住时内存无限涨。
    const MAX_BUFFERED_SAMPLES: usize = SAMPLE_RATE as usize * 30;

    /// **轮询间隔**（毫秒）—— 读包节奏。
    const POLL_INTERVAL_MS: u64 = 10;

    /// **COM HRESULT** —— 权限被拒。
    const E_ACCESSDENIED: i32 = 0x8007_0005u32 as i32;
    /// **AUDCLNT_E_DEVICE_INVALIDATED** —— 设备被禁用／被拔／隐私设置挡了。
    const AUDCLNT_E_DEVICE_INVALIDATED: i32 = 0x8889_0004u32 as i32;

    /// **这一段的实现** —— 返回 `Ok(())` ＝ 麦开好了。
    pub(super) fn run(
        spec: &CaptureSpec,
        stop: &AtomicBool,
        buffer: &Mutex<Samples>,
    ) -> Result<(), WakeErrorKind> {
        // ⚠️ COM 先初始化，且**必须在这个线程上**配一次。
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let we_initialized = hr.is_ok();

        let outcome = (|| -> Result<(), WakeErrorKind> {
            unsafe {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                        .map_err(|_| WakeErrorKind::MicUnavailable)?;

                let device: IMMDevice = match spec.platform_path.as_deref() {
                    // ❶ **点名（带平台路径）** —— 前端当场枚举时拿到的 endpoint id。
                    Some(path) => find_by_endpoint_id(&enumerator, path)?,
                    // ❷ **只给设备 id** —— 落盘的那个 `wasapi_in_*`
                    //    ⇒ ⇒ 这里用**同一把尺**（`crate::devices::short_id`，
                    //    设备契约那一格唯一的那把）把它算回去。
                    None => match spec.device_id.as_str() {
                        // ❸ **哨兵值 `default`** —— 不点名，让系统挑
                        //    （哨兵值也取设备契约那一格的常量，不许各写一份）。
                        id if id.is_empty() || id == crate::devices::DEFAULT_DEVICE_ID => enumerator
                            .GetDefaultAudioEndpoint(eCapture, eConsole)
                            .map_err(|_| WakeErrorKind::MicUnavailable)?,
                        // ❹ **点名那一台** —— 按系统枚举出来的 id 比对。
                        id => find_by_device_id(&enumerator, id)?,
                    },
                };

                let client: IAudioClient = device
                    .Activate(CLSCTX_ALL, None)
                    .map_err(|_| WakeErrorKind::MicPermissionDenied)?;

                let format = WAVEFORMATEX {
                    wFormatTag: WAVE_FORMAT_PCM as u16,
                    nChannels: 1,
                    nSamplesPerSec: SAMPLE_RATE,
                    nAvgBytesPerSec: SAMPLE_RATE * 2,
                    nBlockAlign: 2,
                    wBitsPerSample: 16,
                    cbSize: 0,
                };

                client
                    .Initialize(
                        AUDCLNT_SHAREMODE_SHARED,
                        AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                            | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
                        // 100 ms 缓冲（100 ns 单位）。
                        100_000,
                        0,
                        &format,
                        None,
                    )
                    .map_err(|e| classify(&e))?;

                let capture: IAudioCaptureClient =
                    client.GetService().map_err(|_| WakeErrorKind::CaptureFailed)?;

                client.Start().map_err(|e| classify(&e))?;

                // ❸ **读包循环** —— 没有声音就一直等。
                while !stop.load(Ordering::SeqCst) {
                    let packet = match capture.GetNextPacketSize() {
                        Ok(n) => n,
                        Err(e) => {
                            let _ = client.Stop();
                            return Err(classify(&e));
                        }
                    };
                    if packet == 0 {
                        std::thread::sleep(Duration::from_millis(POLL_INTERVAL_MS));
                        continue;
                    }

                    let mut data: *mut u8 = std::ptr::null_mut();
                    let mut frames: u32 = 0;
                    let mut flags: u32 = 0;
                    if capture
                        .GetBuffer(&mut data, &mut frames, &mut flags, None, None)
                        .is_err()
                    {
                        let _ = client.Stop();
                        return Err(WakeErrorKind::CaptureFailed);
                    }

                    let mut chunk: Samples = Vec::with_capacity(frames as usize);
                    if flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0 {
                        // 静音标记 —— 这一段是零（不许当成「没数据」）。
                        chunk.resize(frames as usize, 0.0);
                    } else if !data.is_null() {
                        let pcm = data as *const i16;
                        for i in 0..frames as usize {
                            chunk.push(f32::from(*pcm.add(i)) / 32768.0);
                        }
                    }
                    let _ = capture.ReleaseBuffer(frames);

                    if !chunk.is_empty() {
                        let mut guard = buffer.lock().unwrap_or_else(|e| e.into_inner());
                        guard.extend_from_slice(&chunk);
                        // ⚠️ 上限**按调用方给的规格**（默认 30 秒；语音钮配更长）
                        //    —— 超过丢最旧（消费端卡住时内存不无限涨的那一格）。
                        let cap = if spec.max_buffered_samples == 0 {
                            MAX_BUFFERED_SAMPLES
                        } else {
                            spec.max_buffered_samples
                        };
                        if guard.len() > cap {
                            let excess = guard.len() - cap;
                            guard.drain(0..excess);
                        }
                    }
                }

                let _ = client.Stop();
                Ok(())
            }
        })();

        if we_initialized {
            unsafe { CoUninitialize() };
        }
        outcome
    }

    /// **按 endpoint id 找那一台**（枚举 ＋ 比对）。
    ///
    /// ⚠️ **为什么不用 `GetDeviceById`** —— 同一份枚举代码既拿名字又拿
    /// endpoint id ⇒ ⇒ 两处口径一致（设备契约那一格）⇒ ⇒ 不用两把尺。
    unsafe fn find_by_endpoint_id(
        enumerator: &IMMDeviceEnumerator,
        endpoint_id: &str,
    ) -> Result<IMMDevice, WakeErrorKind> {
        let collection = enumerator
            .EnumAudioEndpoints(eCapture, windows::Win32::Media::Audio::DEVICE_STATE_ACTIVE)
            .map_err(|_| WakeErrorKind::MicUnavailable)?;
        let count = collection.GetCount().map_err(|_| WakeErrorKind::MicUnavailable)?;
        for index in 0..count {
            let Ok(device) = collection.Item(index) else {
                continue;
            };
            let id = device
                .GetId()
                .ok()
                .and_then(|id| id.to_string().ok())
                .unwrap_or_default();
            if id == endpoint_id {
                return Ok(device);
            }
        }
        // ❶ **点名的那台这次不在** —— 那是「不可用」，不是「没有麦克风」。
        Err(WakeErrorKind::MicUnavailable)
    }

    /// **按设备 id 点名那一台**（`wasapi_in_*`）。
    ///
    /// ⚠️ **用同一把尺算 id**（`crate::devices::short_id` —— 设备契约
    ///    那一格**唯一**的那把尺）⇒ ⇒ 与设备页算出来的是同一个
    /// ⇒ ⇒ 用户选的那台就是这一台 ⇒ ⇒ **不许在这里再写一份派生器**。
    unsafe fn find_by_device_id(
        enumerator: &IMMDeviceEnumerator,
        device_id: &str,
    ) -> Result<IMMDevice, WakeErrorKind> {
        let collection = enumerator
            .EnumAudioEndpoints(eCapture, windows::Win32::Media::Audio::DEVICE_STATE_ACTIVE)
            .map_err(|_| WakeErrorKind::MicUnavailable)?;
        let count = collection.GetCount().map_err(|_| WakeErrorKind::MicUnavailable)?;
        for index in 0..count {
            let Ok(device) = collection.Item(index) else {
                continue;
            };
            let id = device
                .GetId()
                .ok()
                .and_then(|id| id.to_string().ok())
                .unwrap_or_default();
            if id.is_empty() {
                continue;
            }
            if crate::devices::short_id(crate::devices::KIND_MICROPHONE, &id) == device_id {
                return Ok(device);
            }
        }
        // ❶ **点名的那台这次不在** —— 那是「不可用」，不是「没有麦克风」。
        Err(WakeErrorKind::MicUnavailable)
    }

    /// **HRESULT ⇒ 错误族**。
    fn classify(err: &windows::core::Error) -> WakeErrorKind {
        let code = err.code().0;
        if code == E_ACCESSDENIED || code == AUDCLNT_E_DEVICE_INVALIDATED {
            // 权限被拒／设备被隐私设置挡了 —— 说「权限」，别把「设备坏了」。
            WakeErrorKind::MicPermissionDenied
        } else {
            WakeErrorKind::MicUnavailable
        }
    }
}

// ── 其它平台 ────────────────────────────────────────────────────────────

#[cfg(not(windows))]
mod platform {
    //! **诚实报不支持** —— 不许假装有麦克风。
    //!
    //! ⚠️ 返回「不支持」而不是「没麦克风」—— 前者说真话（这一平台
    //! 还没做），后者会让人以为设备坏了。

    use std::sync::atomic::AtomicBool;
    use std::sync::Mutex;

    use super::{CaptureSpec, Samples};
    use crate::wake::core::WakeErrorKind;

    pub(super) fn run(
        _spec: &CaptureSpec,
        _stop: &AtomicBool,
        _buffer: &Mutex<Samples>,
    ) -> Result<(), WakeErrorKind> {
        Err(WakeErrorKind::UnsupportedPlatform)
    }
}
