//! Windows：Win32 **WLAN API**（wlanapi.dll）—— 取当前连接的 SSID。
//!
//! ## 为什么这一条是对的
//!
//! 旧口径用 netsh 的**本地化文本** ⇒ ⇒ 中文 Windows 上那一行不叫 ssid
//! ⇒ ⇒ 解析器**一直返回 None**。而 WLAN API 给的是**原始字节**
//! ⇒ ⇒ **与系统语言无关**。
//!
//! ## 三步
//!
//! ❶ WlanOpenHandle ❷ WlanEnumInterfaces（找 state == connected 的那个）
//! ❸ WlanQueryInterface（opcode = current_connection）⇒ ⇒ dot11Ssid。

use std::ffi::c_void;

use windows::Win32::Foundation::HANDLE;
use windows::Win32::NetworkManagement::WiFi::{
    wlan_intf_opcode_current_connection, wlan_interface_state_connected, WlanCloseHandle,
    WlanEnumInterfaces, WlanFreeMemory, WlanOpenHandle, WlanQueryInterface,
    WLAN_CONNECTION_ATTRIBUTES, WLAN_INTERFACE_INFO_LIST, WLAN_OPCODE_VALUE_TYPE,
};

/// wlanapi 的 API 版本（WLAN_API_VERSION ＝ 2）。
const WLAN_API_VERSION: u32 = 2;

/// 读当前连着的 WiFi 名（SSID）。
pub fn read_ssid() -> Option<String> {
    unsafe {
        let mut negotiated: u32 = 0;
        let mut handle: HANDLE = HANDLE(std::ptr::null_mut());
        if WlanOpenHandle(WLAN_API_VERSION, None, &mut negotiated, &mut handle) != 0 {
            return None;
        }
        let result = query_connected_ssid(handle);
        let _ = WlanCloseHandle(handle, None);
        result
    }
}

/// 枚举接口 → 取当前连接那一格的 SSID。
unsafe fn query_connected_ssid(handle: HANDLE) -> Option<String> {
    let mut list: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
    if WlanEnumInterfaces(handle, None, &mut list) != 0 || list.is_null() {
        return None;
    }
    let mut found: Option<String> = None;
    let count = (*list).dwNumberOfItems;
    let infos = (*list).InterfaceInfo.as_ptr();
    for i in 0..count {
        let info = &*infos.offset(i as isize);
        if info.isState.0 != wlan_interface_state_connected.0 {
            continue;
        }
        let mut data: *mut c_void = std::ptr::null_mut();
        let mut size: u32 = 0;
        let mut value_type: WLAN_OPCODE_VALUE_TYPE = WLAN_OPCODE_VALUE_TYPE(0);
        let guid = &info.InterfaceGuid as *const _;
        if WlanQueryInterface(
            handle,
            guid,
            wlan_intf_opcode_current_connection,
            None,
            &mut size,
            &mut data,
            Some(&mut value_type),
        ) != 0
        {
            continue;
        }
        if !data.is_null() {
            let attrs = data as *const WLAN_CONNECTION_ATTRIBUTES;
            let ssid = &(*attrs).wlanAssociationAttributes.dot11Ssid;
            let len = (ssid.uSSIDLength as usize).min(ssid.ucSSID.len());
            let text = String::from_utf8_lossy(&ssid.ucSSID[..len]).trim().to_string();
            if !text.is_empty() {
                found = Some(text);
            }
            WlanFreeMemory(data);
        }
        if found.is_some() {
            break;
        }
    }
    WlanFreeMemory(list as *const c_void);
    found
}
