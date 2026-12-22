// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;

fn main() {
    // ⚠️ 2026-12-13：**先把大脑要用的落点全部显式指好**（providers / identity /
    //    flow / logs / tasks / 模型默认配置）—— ⇒ ⇒ 大脑**不用**自己回落。
    //
    //    ⚠️ **为什么必须显式**：大脑原来的回落是
    //    `std::env::var("HOME").unwrap_or_else(|_| ".")` ⇒ ⇒ **Windows 上没有
    //    `HOME`** ⇒ ⇒ 回落成 `"."` ⇒ ⇒ 相对进程当前工作目录 ⇒ ⇒ 每次启动
    //    读一个**从未存在**的空目录 ⇒ ⇒ 用户看到的「供应商信息空了」。
    //
    //    ⚠️ 显式设置**优先于**回落 ⇒ ⇒ 两边不冲突（回落只是兜底）。
    shadow_desktop_lib::data_root::install_brain_env();
    // ⚠️ **必须在大脑起来之前指好落点** —— 大脑的 `TaskStore::new()`
    // 在构造时就把库读出来 ⇒ ⇒ 指晚了，前面那些任务就白建了。
    point_the_encephalon_at_a_task_file();
    // ⚠️ **记忆库这一条链：桌面端写时就带向量**（热层关掉）—— 见下面那一条。
    point_the_hippocampus_at_write_time_vectors();
    shadow_desktop_lib::run()
}

/// **大脑任务库的落盘文件** —— 宿主显式给 ⇒ ⇒ 大脑零猜测。
///
/// ⚠️ **为什么桌面必须指**：大脑的 `TaskStore::new()` **只在宿主显式指过**
/// 时才落盘（`ENCEPHALON_TASKS_FILE`；没指就退到「供应商文件的兄弟
/// 文件」—— 而桌面**没有**给供应商文件 ⇒ ⇒ 桌面大脑的任务**重启即失**
/// ⇒ ⇒ 「对话里建的任务，桌面重启后还在」这句话对不上。
///
/// ⚠️ **为什么不按 `$HOME` 猜**：大脑那边**故意**不设 `$HOME` 默认
/// ⇒ ⇒ 那是「跑一次 `cargo test` 就把测试任务写进用户真实文件」的污染入口
/// ⇒ ⇒ **只有宿主显式指过，才落盘**。
///
/// ⚠️ **落点跟 admin key 同目录**（**数据根**）⇒ ⇒ 跟这把钥匙、跟桌面
/// 自己的用户数据住在一起（release 档 Windows 上是 `%APPDATA%\shadow`）。
fn tasks_file_path() -> Option<PathBuf> {
    Some(shadow_desktop_lib::data_root::resolve_all().tasks_file)
}

/// 指路 —— **只在宿主没指过的时候**指（运维显式指定的赢）。
fn point_the_encephalon_at_a_task_file() {
    if std::env::var_os("ENCEPHALON_TASKS_FILE").is_some() {
        return;
    }
    let Some(path) = tasks_file_path() else {
        return;
    };
    std::env::set_var("ENCEPHALON_TASKS_FILE", path);
}

/// **桌面端这条链上的记忆库：写时就带向量**（热层关掉）。
///
/// ⚠️ **为什么桌面端要关掉热层**（2026-12-22 真机实测的读数）：
/// 热层（`HIPPOCAMPUS_HOT_ENABLED`，默认开）把新写的记忆**先放成文本**、
/// 等晋升时再批量算向量 ⇒ ⇒ 三个后果，每一个都在用户脸上：
///   ① **写回包的 `embedding` 是 null**（向量还没算）⇒ ⇒ 读数像「没算」；
///   ② **向量通道只搜冷层** ⇒ ⇒ **刚写进去的记忆语义搜不到**；
///   ③ 晋升那一刻算出来的向量可能落在**兜底空间**里（模型那一格还没接上时）
///      ⇒ ⇒ **索引里混进另一个空间的向量** ⇒ ⇒ 真向量永远匹配不上。
///
/// 桌面端是**人工节奏**（一次一条记忆）⇒ ⇒ 热层省下的那点 provider 调用在这
/// 里没有意义，而上面三条每一条都在用户脸上。
/// ⇒ ⇒ 脑服务那条**批量灌入**的路**照旧开着**热层（那里才需要它）。
///
/// ⚠️ **运维显式指定的赢**（与任务库那一条同规矩）。
fn point_the_hippocampus_at_write_time_vectors() {
    if std::env::var_os("HIPPOCAMPUS_HOT_ENABLED").is_some() {
        return;
    }
    std::env::set_var("HIPPOCAMPUS_HOT_ENABLED", "off");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_task_file_lives_beside_the_admin_key() {
        let path = tasks_file_path().expect("the desktop must have a data root");
        assert!(path.ends_with("tasks.json"), "got: {path:?}");
        // ⚠️ **跟 admin key 同一个目录** ⇒ ⇒ 一个地方能找到两样东西。
        let admin = shadow_desktop_lib::data_root::resolve_all().admin_key_file;
        assert_eq!(
            path.parent(),
            admin.parent(),
            "the task file must live beside the admin key"
        );
    }
}
