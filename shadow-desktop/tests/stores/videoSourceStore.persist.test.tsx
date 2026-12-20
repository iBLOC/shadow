// @vitest-environment jsdom
/**
 * 持久化往返 —— Map 字段不许在重启后变成普通对象。
 * ============================================================================
 *
 * ## 它补的是哪一格（真机读数 2026-12-20）
 *
 * ⚠️ zustand 的 persist 走 JSON ⇒ ⇒ JSON.stringify(new Map()) ＝「{}」
 * ⇒ ⇒ 重启后再读回来，那个字段是**普通对象**
 * ⇒ ⇒ state.available.values() 抛
 * 「TypeError: t.available.values is not a function」
 * ⇒ ⇒ 真机现场：已装包（2026-12-19 15:52 那一版）崩在设置页「视频」分区；
 *    WebView2 的 localStorage 里那份载荷逐字是
 * 「{"catalog":[],"activeId":null,"available":{},…}」。
 *
 * ## 五条判据
 *   ① 旧载荷（available＝{}）读回来之后，available 必须是 Map；
 *   ② 坏载荷（不是 JSON）不许把应用带崩；
 *   ③ 写出去的载荷里，catalog 必须是 entries 数组，available 不许落盘
 *      （它是本机枚举的现场 ⇒ 落盘就是一句谎）；
 *   ④ 渲染面：available 是普通对象时，卡片不许抛 TypeError，而且要说真话；
 *   ⑤ 孪生：形状正常时界面不许误报。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const mockListVideoSources = vi.fn();
const mockPutVideoSources = vi.fn();

vi.mock("../../src/lib/encephalonClient", () => ({
  encephalonClient: {
    listVideoSources: (...args: unknown[]) => mockListVideoSources(...args),
    putVideoSources: (...args: unknown[]) => mockPutVideoSources(...args),
  },
}));

import { useVideoSourceStore, type RawDevice, type VideoSource } from "../../src/stores/videoSourceStore";
import { VideoSourcesCard } from "../../src/components/business/VideoSourcesCard/VideoSourcesCard";

const KEY = "shadow.videoSources.v1";

/** ⚠️ **真机那份载荷**（2026-12-20 从 WebView2 的 leveldb 里逐字抠出来的）。 */
const REAL_LEGACY_PAYLOAD = JSON.stringify({
  state: {
    catalog: [],
    activeId: null,
    available: {},
    sync: "idle",
    lastSyncAt: 1797691642007,
  },
  version: 0,
});

function sampleSource(): VideoSource {
  return {
    id: "vsrc_1",
    deviceId: "dev-1",
    label: "Cam 1",
    kind: "uvc",
    transport: "browser",
    capabilities: {},
    active: true,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  };
}

describe("videoSourceStore 的持久化往返（Map 字段不许变成普通对象）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockListVideoSources.mockResolvedValue({ sources: [], activeId: null });
    mockPutVideoSources.mockResolvedValue({});
    useVideoSourceStore.setState({
      catalog: new Map(),
      activeId: null,
      available: new Map(),
      sync: "idle",
      syncError: undefined,
    });
  });

  it("① 旧载荷（available＝{}）读回来之后，available 必须是 Map", async () => {
    localStorage.setItem(KEY, REAL_LEGACY_PAYLOAD);

    await useVideoSourceStore.persist.rehydrate();

    const state = useVideoSourceStore.getState();
    expect(state.available).toBeInstanceOf(Map);
    expect(state.catalog).toBeInstanceOf(Map);
    // ⚠️ **真机崩的就是这一行** —— 它不许再抛。
    expect(() => Array.from(state.available.values())).not.toThrow();
  });

  it("② 坏载荷（不是 JSON）不许把应用带崩", async () => {
    localStorage.setItem(KEY, "{ this is not json");

    await expect(useVideoSourceStore.persist.rehydrate()).resolves.toBeUndefined();
    expect(useVideoSourceStore.getState().available).toBeInstanceOf(Map);
  });

  it("③ 写出去的载荷：catalog 是 entries 数组，available 不落盘（更不许是 {}）", () => {
    useVideoSourceStore.setState({
      catalog: new Map([["dev-1", sampleSource()]]),
      available: new Map([["dev-2", { deviceId: "dev-2", label: "Cam 2" }]]),
    });

    const raw = localStorage.getItem(KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw as string);
    expect(Array.isArray(parsed.state.catalog)).toBe(true);
    // ⚠️ **available 是本机枚举的现场** ⇒ ⇒ 落盘就是一句谎 ⇒ ⇒ 不落盘。
    expect(parsed.state.available).toBeUndefined();
    // ⚠️ 那个毒载荷的形状（{}）永远不许再出现。
    expect(raw).not.toContain("\"available\":{}");
  });

  it("④ 渲染面：available 是普通对象时，卡片不许抛 TypeError，而且要说真话", () => {
    useVideoSourceStore.setState({
      catalog: new Map(),
      available: {} as unknown as Map<string, RawDevice>,
    });

    expect(() => render(<VideoSourcesCard />)).not.toThrow();
    // ⚠️ 形状不对 ⇒ ⇒ 出声（不许静默显示成「没有设备」）。
    expect(screen.getByTestId("video-sources-shape-warning")).toBeTruthy();
  });

  it("⑤ 孪生：形状正常时，界面不许误报", () => {
    useVideoSourceStore.setState({
      catalog: new Map(),
      available: new Map([["dev-2", { deviceId: "dev-2", label: "Cam 2" }]]),
    });

    render(<VideoSourcesCard />);
    expect(screen.queryByTestId("video-sources-shape-warning")).toBeNull();
  });
});
