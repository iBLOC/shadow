#!/usr/bin/env node
/**
 * 从 **Cargo.lock** 里解析两个上游 git 源的**精确 commit**（CI 接线用）。
 * ============================================================================
 *
 * ## 为什么要有它
 *
 * 矩阵闸要判「上游换了没有」⇒ ⇒ CI 必须检出**与 neuron 现在在用的那一版**上游
 * ⇒ ⇒ 而那一版**只写在 Cargo.lock 里**⇒ ⇒ ⇒ 所以 CI 从 lock 解析 ⇒ ⇒
 * **不许在 workflow 里写死 commit**（写死 ⇒ ⇒ 两边各说各话 ⇒ ⇒ 假红）。
 *
 * ## 用法
 *
 *   node scripts/resolve-upstream-commits.mjs <Cargo.lock 路径>
 *
 * 输出两行 `KEY=值` ⇒ ⇒ 可直接 `source` 进 shell。
 *
 * 退出码：**0 绿 / 2 判不了**（lock 里没有那两个 git 源 ⇒ ⇒ 判不了）。
 */

import { readFileSync } from 'node:fs';
import { lockGitCommit } from './gen-model-engine-matrix.mjs';

const path = process.argv[2];
if (!path) {
  console.error('用法：node scripts/resolve-upstream-commits.mjs <Cargo.lock>');
  process.exit(2);
}

let lock;
try {
  lock = readFileSync(path, 'utf8');
} catch (e) {
  console.error('判不了：读不到 ' + path + ' ⇒ ⇒ ' + e.message);
  process.exit(2);
}

const mistral = lockGitCommit(lock, 'EricLBuehler/mistral.rs');
const llama = lockGitCommit(lock, 'utilityai/llama-cpp-rs');
if (!mistral || !llama) {
  console.error('判不了：Cargo.lock 里没有那两个 git 源 ⇒ ⇒ 定位不到上游 commit');
  process.exit(2);
}

console.log('MISTRALRS_COMMIT=' + mistral);
console.log('LLAMA_CPP_COMMIT=' + llama);
