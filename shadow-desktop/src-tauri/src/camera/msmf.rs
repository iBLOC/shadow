//! Windows 后端 —— Media Foundation 枚举 ＋ `IMFSourceReader` 采帧。
//!
//! ## 权限那一格为什么在这里不存在
//!
//! 非打包桌面应用的相机隐私由 `ConsentStore\webcam\NonPackaged` 管（实测
//! Allow）；webview 那道 `PermissionRequested` 只管 `getUserMedia`，与
//! 原生 MF 无关 ⇒ 枚举/采帧在原生层畅通。
//!
//! ## 每次调用的生命周期（无会话、无泄漏面）
//!
//! `MFStartup → 枚举激活点 → ActivateObject → SourceReader(RGB32) →
//! ReadSample → Lock → RGBA → JPEG → 全部释放 → MFShutdown`。
//! 独立会话 ⇒ 相机在两次调用之间归还给别的应用；调用方定节拍。
//!
//! ⚠️ 签名全部对着 `windows 0.61.3` 的生成代码核过（2026-12-20 第一轮
//! cargo check 的 24 条 E0xxx 就是按猜的签名撞出来的）：`MFStartup(u32,u32)`
//! ／`MFEnumDeviceSources` 收**裸双指针**（不是 `Box<[T]>`）／
//! `ActivateObject<T>()` 是**零参泛型**／`SetCurrentMediaType` **只收类型**
//! ／`ReadSample` 的 flags 是**裸 u32** 且多一个 `pdwstreamflags` ／
//! `IMFMediaBuffer::Lock` 的 len/maxlen **参数序互换**。

use super::{
    nv12_to_rgba, rgb32_to_rgba, transport_of, CameraBackend, CameraDeviceInfo, CameraError,
    CameraFormatInfo, CameraFrame, short_id,
};
use base64::Engine as _;
use windows::core::{GUID, PWSTR};
use windows::Win32::Media::MediaFoundation::{
    MFCreateAttributes, MFCreateSourceReaderFromMediaSource, MFEnumDeviceSources, MFShutdown,
    MFStartup, MF_DEVSOURCE_ATTRIBUTE_FRIENDLY_NAME,
    MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE, MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_GUID,
    MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_SYMBOLIC_LINK,
    MF_MT_FRAME_SIZE, MF_MT_SUBTYPE, MEDIASUBTYPE_MJPG, MEDIASUBTYPE_NV12, MEDIASUBTYPE_RGB32,
    MEDIASUBTYPE_YUY2,
    MFSTARTUP_NOSOCKET, IMFActivate, IMFAttributes, IMFSourceReader, MF_SOURCE_READERF_ERROR,
    MF_SOURCE_READER_FIRST_VIDEO_STREAM, MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING,
};
use windows::Win32::System::Com::CoTaskMemFree;

/// `MF_VERSION ＝ (MF_SDK_VERSION << 16) | MF_API_VERSION ＝ 0x2<<16 | 0x70`
/// （windows 0.61 没生成这个常量 ⇒ 本地算，附出处免得将来有人怀疑魔数）。
const MF_VERSION: u32 = 0x0002_0070;

/// MFStartup 是引用计数的（每个 Startup 配一个 Shutdown），逐调用开关 ⇒ 无全局状态。
fn mf_startup() -> Result<(), CameraError> {
    unsafe { MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET) }
        .map_err(|e| CameraError::EnumerateFailed(format!("MFStartup failed: {e}")))
}

/// 读 MF 分配的 UTF-16 串并归还内存（`GetAllocatedString` 走 CoTaskMemAlloc）。
unsafe fn take_allocated_string(w: PWSTR, len: u32) -> String {
    let s = unsafe { std::slice::from_raw_parts(w.0, len as usize) };
    let owned = String::from_utf16_lossy(s);
    unsafe { CoTaskMemFree(Some(w.0.cast::<core::ffi::c_void>())) };
    owned
}

/// 一台设备的激活点 ＋ 两条元数据（符号链接 ＝ 点名采帧的钥匙）。
struct RawDevice {
    activate: IMFActivate,
    symbolic_link: String,
    friendly_name: String,
}

/// 子类型 GUID ⇒ 短名（其余给十六进制，不猜）。
fn subtype_name(g: &GUID) -> String {
    if *g == MEDIASUBTYPE_MJPG {
        "MJPG".into()
    } else if *g == MEDIASUBTYPE_NV12 {
        "NV12".into()
    } else if *g == MEDIASUBTYPE_RGB32 {
        "RGB32".into()
    } else if *g == MEDIASUBTYPE_YUY2 {
        "YUY2".into()
    } else {
        format!("subtype-{:032x}", u128::from(*g))
    }
}

/// SourceReader 的**完整原生类型表**（索引循环到 MF_E_NO_MORE_TYPES 为止）。
unsafe fn native_media_types(
    reader: &IMFSourceReader,
    stream: u32,
) -> Result<Vec<super::CameraFormatInfo>, CameraError> {
    let mut out = Vec::new();
    for index in 0..64u32 {
        let mt = match unsafe { reader.GetNativeMediaType(stream, index) } {
            Ok(mt) => mt,
            Err(_) => break, // 表尾（正常出口）
        };
        let packed = unsafe { mt.GetUINT64(&MF_MT_FRAME_SIZE) }.map_err(|e| {
            CameraError::CaptureFailed(format!("MF_MT_FRAME_SIZE failed: {e}"))
        })?;
        let subtype = unsafe { mt.GetGUID(&MF_MT_SUBTYPE) }.unwrap_or_default();
        out.push(super::CameraFormatInfo {
            width: (packed >> 32) as u32,
            height: packed as u32,
            subtype: subtype_name(&subtype),
        });
    }
    Ok(out)
}

unsafe fn list_activates() -> Result<Vec<RawDevice>, CameraError> {
    // ⚠️ MSDN 真形状：MFEnumDeviceSources 的第一参是**属性存储**（可空）——
    // 「要哪类设备」要先把 MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE 设进店里递进去，
    // 不是直接递 VIDCAP GUID（第一版按猜的形状写 ⇒ cargo check 当场抓的）。
    let mut attrs = None;
    unsafe { MFCreateAttributes(&mut attrs, 1) }.map_err(|e| {
        CameraError::EnumerateFailed(format!("MFCreateAttributes failed: {e}"))
    })?;
    let attrs = attrs.ok_or_else(|| {
        CameraError::EnumerateFailed("MFCreateAttributes returned null".into())
    })?;
    unsafe {
        attrs.SetGUID(&MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE, &MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_GUID)
    }
    .map_err(|e| {
        CameraError::EnumerateFailed(format!("SetGUID(SOURCE_TYPE) failed: {e}"))
    })?;

    let mut ptr: *mut Option<IMFActivate> = std::ptr::null_mut();
    let mut count = 0u32;
    unsafe { MFEnumDeviceSources(Some(&attrs), &mut ptr, &mut count) }.map_err(|e| {
        CameraError::EnumerateFailed(format!("MFEnumDeviceSources failed: {e}"))
    })?;

    let mut out = Vec::new();
    if !ptr.is_null() && count > 0 {
        let list = unsafe { std::slice::from_raw_parts(ptr, count as usize) };
        for a in list {
            let Some(a) = a else { continue };
            unsafe {
                let mut sym = PWSTR::null();
                let mut sym_len = 0u32;
                if a.GetAllocatedString(
                    &MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_SYMBOLIC_LINK,
                    &mut sym,
                    &mut sym_len,
                )
                .is_err()
                    || sym.is_null()
                {
                    continue; // 没有符号链接的源点不了名 ⇒ 跳过（说真话的枚举）
                }
                let symbolic_link = take_allocated_string(sym, sym_len);

                let mut name = PWSTR::null();
                let mut name_len = 0u32;
                let friendly_name = if a
                    .GetAllocatedString(&MF_DEVSOURCE_ATTRIBUTE_FRIENDLY_NAME, &mut name, &mut name_len)
                    .is_ok()
                    && !name.is_null()
                {
                    take_allocated_string(name, name_len)
                } else {
                    String::new()
                };
                out.push(RawDevice {
                    activate: a.clone(),
                    symbolic_link,
                    friendly_name,
                });
            }
        }
    }
    unsafe { CoTaskMemFree(Some(ptr.cast::<core::ffi::c_void>())) };
    Ok(out)
}

/// Windows 后端（Media Foundation）。
pub struct MfBackend;

impl CameraBackend for MfBackend {
    fn enumerate(&self) -> Result<Vec<CameraDeviceInfo>, CameraError> {
        mf_startup()?;
        let res = unsafe { list_activates() };
        let _ = unsafe { MFShutdown() };
        let devs = res?;
        Ok(devs
            .into_iter()
            .map(|d| CameraDeviceInfo {
                device_id: short_id(&d.symbolic_link),
                label: d.friendly_name,
                kind: "uvc",
                transport: transport_of(&d.symbolic_link),
                platform_path: Some(d.symbolic_link),
            })
            .collect())
    }

    fn capture(&self, device_id: Option<&str>) -> Result<CameraFrame, CameraError> {
        mf_startup()?;
        let res = unsafe { self.capture_inner(device_id) };
        let _ = unsafe { MFShutdown() };
        res
    }

    fn formats(&self, device_id: Option<&str>) -> Result<Vec<CameraFormatInfo>, CameraError> {
        mf_startup()?;
        let res = unsafe { self.formats_inner(device_id) };
        let _ = unsafe { MFShutdown() };
        res
    }
}

impl MfBackend {
    /// 点名一帧。`device_id` 为空 ＝ 枚举序第一台；给了就按 [`short_id`] 匹配
    /// （匹配不到时报**当下可点名清单**，不猜）。
    unsafe fn capture_inner(&self, device_id: Option<&str>) -> Result<CameraFrame, CameraError> {
        let devs = unsafe { list_activates()? };
        if devs.is_empty() {
            return Err(CameraError::CaptureFailed(
                "no video capture device present".into(),
            ));
        }
        let chosen = match device_id {
            None => &devs[0],
            Some(id) => devs
                .iter()
                .find(|d| short_id(&d.symbolic_link) == id)
                .ok_or_else(|| {
                    let available = devs
                        .iter()
                        .map(|d| format!("{} ({})", d.friendly_name, short_id(&d.symbolic_link)))
                        .collect::<Vec<_>>()
                        .join(", ");
                    CameraError::DeviceNotFound(format!("{id} — available: {available}"))
                })?,
        };

        // 激活 → SourceReader（windows 0.61 的 ActivateObject 是零参泛型）
        let source: windows::Win32::Media::MediaFoundation::IMFMediaSource = chosen
            .activate
            .ActivateObject()
            .map_err(|e| {
                CameraError::CaptureFailed(format!(
                    "ActivateObject({}) failed: {e}",
                    chosen.friendly_name
                ))
            })?;

        // ⚠️ **不做类型转换**（真机两档实测都被拒：RGB32 不完整类型 0xC00D36B4／
        //    视频处理器属性 SetItem 0xC00D36BD）⇒ 主路＝**原生 MJPEG 直通**：
        //    MJPEG 帧本身就是一张完整 JPEG ⇒ 字节原样 base64 ＝ image/jpeg。
        //    非 MJPEG 的源走「原生完整类型只换 SUBTYPE」的 RGB32 档（这类源
        //    通常自带未压缩输出，不需要视频处理器；若仍拒 ⇒ 照实报错）。
        let reader: IMFSourceReader =
            unsafe { MFCreateSourceReaderFromMediaSource(&source, None::<&IMFAttributes>) }
                .map_err(|e| {
                    CameraError::CaptureFailed(format!(
                        "MFCreateSourceReaderFromMediaSource failed: {e}"
                    ))
                })?;
        let stream = MF_SOURCE_READER_FIRST_VIDEO_STREAM.0 as u32;
        unsafe { reader.SetStreamSelection(stream, true) }.map_err(|e| {
            CameraError::CaptureFailed(format!("SetStreamSelection failed: {e}"))
        })?;

        // ⚠️ **档位选择**：枚举全部原生类型 ⇒ 自动选**面积最大**的一档
        //    （原生默认档常是 160×120 的最小档 ⇒ 采帧质量不可用——真机实测）。
        //    选中的是**源自己的完整原生类型**（真机实测：完整原生类型可直接
        //    SetCurrentMediaType；不完整类型／换子类型都会被拒 0xC00D36B4）。
        let native_table = unsafe { native_media_types(&reader, stream) }?;
        let chosen_index = super::pick_largest(
            &native_table
                .iter()
                .map(|f| (f.width, f.height))
                .collect::<Vec<_>>(),
        )
        .ok_or_else(|| {
            CameraError::CaptureFailed("camera exposes no native media types".into())
        })?;
        let chosen_mt = unsafe { reader.GetNativeMediaType(stream, chosen_index as u32) }.map_err(
            |e| CameraError::CaptureFailed(format!("GetNativeMediaType(chosen) failed: {e}")),
        )?;
        unsafe { reader.SetCurrentMediaType(stream, None, &chosen_mt) }.map_err(|e| {
            CameraError::CaptureFailed(format!("SetCurrentMediaType(native) failed: {e}"))
        })?;
        let packed = unsafe { chosen_mt.GetUINT64(&MF_MT_FRAME_SIZE) }.map_err(|e| {
            CameraError::CaptureFailed(format!("MF_MT_FRAME_SIZE failed: {e}"))
        })?;
        let width = (packed >> 32) as u32;
        let height = packed as u32;

        let native_subtype = unsafe { chosen_mt.GetGUID(&MF_MT_SUBTYPE) }.unwrap_or_default();
        // ⚠️ **按原生类型采帧，不做任何类型协商**（三档真机实测都被拒：
        // RGB32 不完整类型／RGB32 完整类型 0xC00D36B4／视频处理器属性
        // 0xC00D36BD）⇒ 支持的两族原生档：MJPEG（帧就是 JPEG，直通）与
        // NV12（UVC 最常见未压缩档 ⇒ 自带转换）；其余照实报错并带 subtype。
        let is_mjpeg = native_subtype == MEDIASUBTYPE_MJPG;
        let is_nv12 = native_subtype == MEDIASUBTYPE_NV12;
        if !is_mjpeg && !is_nv12 {
            return Err(CameraError::CaptureFailed(format!(
                "unsupported native subtype {native_subtype:?} (supported: MJPG, NV12)"
            )));
        }

        // 读一帧（flags 是裸 u32；多一个 pdwstreamflags 参数）。
        // ⚠️ **首帧允许空**：相机在预热（第一帧要 100-300ms 才就绪）或刚被别的
        //    应用让出 ⇒ ReadSample 可能先回空样本 ⇒ 重试若干次再判死。
        let mut sample = None;
        let mut stream_index = 0u32;
        let mut flags = 0u32;
        let mut timestamp = 0i64;
        for attempt in 0..10u32 {
            sample = None;
            flags = 0u32;
            unsafe {
                reader.ReadSample(
                    stream,
                    0,
                    Some(&mut stream_index),
                    Some(&mut flags),
                    Some(&mut timestamp),
                    Some(&mut sample),
                )
            }
            .map_err(|e| CameraError::CaptureFailed(format!("ReadSample failed: {e}")))?;
            if flags & MF_SOURCE_READERF_ERROR.0 as u32 != 0 {
                return Err(CameraError::CaptureFailed("ReadSample reported error".into()));
            }
            if sample.is_some() {
                break;
            }
            if attempt == 9 {
                return Err(CameraError::CaptureFailed(
                    "no frame after 10 ReadSample attempts (camera busy or still warming up?)".into(),
                ));
            }
            std::thread::sleep(std::time::Duration::from_millis(120));
        }
        let sample = sample.ok_or_else(|| {
            CameraError::CaptureFailed("ReadSample returned no sample (end of stream?)".into())
        })?;

        // Lock → 帧字节（⚠️ windows 0.61 的 Lock 参数序：maxlen 在前；
        // ConvertToContiguousBuffer 零参返回 buffer）
        let buffer = unsafe { sample.ConvertToContiguousBuffer() }.map_err(|e| {
            CameraError::CaptureFailed(format!("ConvertToContiguousBuffer failed: {e}"))
        })?;
        let mut data = std::ptr::null_mut();
        let mut len = 0u32;
        let mut max_len = 0u32;
        unsafe { buffer.Lock(&mut data, Some(&mut max_len), Some(&mut len)) }.map_err(|e| {
            CameraError::CaptureFailed(format!("IMFMediaBuffer::Lock failed: {e}"))
        })?;
        let frame = (|| -> Result<(Vec<u8>, u32, u32), CameraError> {
            let raw = unsafe { std::slice::from_raw_parts(data, len as usize) };
            if is_mjpeg {
                Ok((raw.to_vec(), width, height))
            } else {
                // NV12（UVC 最常见未压缩档）⇒ 自带 BT.601 转换
                let rgba = nv12_to_rgba(raw, width, height)?;
                let img = image::RgbaImage::from_raw(width, height, rgba).ok_or_else(|| {
                    CameraError::CaptureFailed(format!(
                        "RGBA buffer mismatch for {width}x{height}"
                    ))
                })?;
                // ⚠️ JPEG 没有 alpha ⇒ 编码器不吃 Rgba8 ⇒ 转 Rgb8 再编。
                let rgb = image::DynamicImage::ImageRgba8(img).to_rgb8();
                let mut jpeg = std::io::Cursor::new(Vec::new());
                rgb.write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(
                    &mut jpeg, 80,
                ))
                .map_err(|e| {
                    CameraError::CaptureFailed(format!("JPEG encode failed: {e}"))
                })?;
                Ok((jpeg.into_inner(), width, height))
            }
        })();
        unsafe { buffer.Unlock() };
        let (jpeg_bytes, width, height) = frame?;

        let frame = CameraFrame {
            jpeg_b64: base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes),
            width,
            height,
            label: chosen.friendly_name.clone(),
        };
        Ok(frame)
    }

    /// 该设备的原生档位表（与 capture 同一条点名逻辑）。
    unsafe fn formats_inner(
        &self,
        device_id: Option<&str>,
    ) -> Result<Vec<CameraFormatInfo>, CameraError> {
        let devs = unsafe { list_activates()? };
        let chosen = match device_id {
            None => devs.first().ok_or_else(|| {
                CameraError::CaptureFailed("no video capture device present".into())
            })?,
            Some(id) => devs
                .iter()
                .find(|d| short_id(&d.symbolic_link) == id)
                .ok_or_else(|| {
                    let available = devs
                        .iter()
                        .map(|d| format!("{} ({})", d.friendly_name, short_id(&d.symbolic_link)))
                        .collect::<Vec<_>>()
                        .join(", ");
                    CameraError::DeviceNotFound(format!("{id} — available: {available}"))
                })?,
        };
        let source: windows::Win32::Media::MediaFoundation::IMFMediaSource = chosen
            .activate
            .ActivateObject()
            .map_err(|e| {
                CameraError::CaptureFailed(format!(
                    "ActivateObject({}) failed: {e}",
                    chosen.friendly_name
                ))
            })?;
        let reader: IMFSourceReader =
            unsafe { MFCreateSourceReaderFromMediaSource(&source, None::<&IMFAttributes>) }
                .map_err(|e| {
                    CameraError::CaptureFailed(format!(
                        "MFCreateSourceReaderFromMediaSource failed: {e}"
                    ))
                })?;
        let stream = MF_SOURCE_READER_FIRST_VIDEO_STREAM.0 as u32;
        unsafe { native_media_types(&reader, stream) }
    }
}
