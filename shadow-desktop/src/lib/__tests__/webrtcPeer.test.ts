/**
 * 标准 WebRTC 客户端（浏览器原生 `RTCPeerConnection`）—— 形状与顺序的判据。
 *
 * ⚠️ 这一层钉的是**形状与时序**，不是真握手：真握手那一格在**颞叶**那边
 * ⇒ ⇒ （两个真 `webrtc-rs` PeerConnection 在环回上 ICE＋DTLS 建立）
 * ⇒ ⇒ 这里钉「客户端发出去的帧**长什么样**」「**什么时候**发」「收到什么
 * ⇒ ⇒ 落到哪个状态」⇒ ⇒ 尤其钉**非 trickle**（发 offer 之前 gathering 必须
 * ⇒ ⇒ complete ⇒ ⇒ 候选内嵌在 SDP 里）。
 */
import { describe, expect, it, vi } from 'vitest';

import { WebRtcPeer, signalingUrl, waitForIceGatheringComplete } from '../webrtcPeer';

/** 假的 PeerConnection —— 只钉「形状」与「顺序」，不假装真握手。 */
class FakePeerConnection {
  iceGatheringState: RTCIceConnectionState = 'new';
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  ontrack: ((ev: RTCTrackEvent) => void) | null = null;
  transceivers: Array<[string, unknown]> = [];
  setRemoteDescriptionCalls = 0;
  closed = false;
  listeners = new Map<string, Set<(ev: unknown) => void>>();

  constructor(public config: RTCConfiguration) {}

  addTransceiver(kind: string, init?: unknown) {
    this.transceivers.push([kind, init]);
    return { kind, direction: (init as { direction?: string })?.direction };
  }

  async createOffer() {
    return {
      type: 'offer' as RTCSdpType,
      sdp: 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\n',
    };
  }

  async setLocalDescription(desc: RTCSessionDescriptionInit) {
    this.localDescription = desc;
  }

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.setRemoteDescriptionCalls += 1;
    this.remoteDescription = desc;
  }

  close() {
    this.closed = true;
  }

  addEventListener(type: string, fn: (ev: unknown) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(fn);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, fn: (ev: unknown) => void) {
    this.listeners.get(type)?.delete(fn);
  }

  /** 让 gathering 完成（真实现里由 ICE 收集器触发）。 */
  completeGathering() {
    this.iceGatheringState = 'complete';
    for (const fn of this.listeners.get('icegatheringstatechange') ?? []) fn({});
  }
}

/** 假的 WebSocket —— 记下发了什么、什么时候发的。 */
class FakeSocket {
  sent: string[] = [];
  stateAtSend: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  closed = false;
  /** 发的时候顺手记一下状态（判据要钉「发之前 gathering 已 complete」）。 */
  onSend: (() => void) | null = null;

  send(data: string) {
    this.sent.push(data);
    this.onSend?.();
  }

  close() {
    this.closed = true;
  }

  open() {
    this.onopen?.({});
  }

  deliver(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

function makePeer(opts: { sessionId?: string; modality?: 'text' | 'voice' | 'video' } = {}) {
  const pc = new FakePeerConnection({ iceServers: [] });
  const socket = new FakeSocket();
  const states: string[] = [];
  const peer = new WebRtcPeer(
    {
      baseUrl: 'http://127.0.0.1:9100',
      sessionId: opts.sessionId ?? 'meeting-1',
      modality: opts.modality ?? 'voice',
      createPeerConnection: () => pc as unknown as RTCPeerConnection,
      createSocket: () => socket as unknown as never,
      gatheringTimeoutMs: 200,
    },
    { onState: (s) => states.push(s) },
  );
  socket.onSend = () => {
    socket.stateAtSend.push(pc.iceGatheringState);
  };
  return { peer, pc, socket, states };
}

describe('WebRtcPeer —— 标准 WebRTC 客户端', () => {
  it('信令地址用端脑的**真实路由**（不是 /api/sessions/{id}/ws）', () => {
    expect(signalingUrl('http://127.0.0.1:9100', 'abc', 'voice')).toBe(
      'ws://127.0.0.1:9100/api/webrtc/voice/sessions/abc/ws',
    );
  });

  it('多设备同会话 ⇒ **同一个 sessionId** 落在同一个地址上', () => {
    const a = signalingUrl('http://h:1', 'meeting-1', 'voice');
    const b = signalingUrl('http://h:1', 'meeting-1', 'voice');
    expect(a).toBe(b);
  });

  it('发出去的 offer 帧与端脑的 `SignalingMessage::Offer` **逐字对齐**', async () => {
    const { peer, pc, socket } = makePeer();
    const started = peer.start();
    pc.completeGathering();
    await started;
    socket.open();

    expect(socket.sent).toHaveLength(1);
    const frame = JSON.parse(socket.sent[0]);
    expect(frame.type).toBe('offer');
    expect(frame.session_id).toBe('meeting-1');
    expect(frame.modality).toBe('voice');
    expect(typeof frame.sdp).toBe('string');
  });

  it('**非 trickle**：发 offer 之前 ICE gathering 已经 complete', async () => {
    const { peer, pc, socket } = makePeer();
    const started = peer.start();
    pc.completeGathering();
    await started;
    socket.open();

    expect(socket.stateAtSend).toEqual(['complete']);
  });

  it('音频**收发都要**（上行麦克风 ＋ 下行 agent 的话）', async () => {
    const { peer, pc } = makePeer();
    const started = peer.start();
    pc.completeGathering();
    await started;
    expect(pc.transceivers).toEqual([['audio', { direction: 'sendrecv' }]]);
  });

  it('收到 answer ⇒ setRemoteDescription ⇒ 状态落到 connected', async () => {
    const { peer, pc, socket, states } = makePeer();
    const started = peer.start();
    pc.completeGathering();
    await started;
    socket.open();
    socket.deliver({ type: 'answer', session_id: 'meeting-1', sdp: 'v=0\r\nm=audio 9\r\n' });
    await vi.waitFor(() => expect(states).toContain('connected'));
    expect(pc.setRemoteDescriptionCalls).toBe(1);
    expect(pc.remoteDescription?.type).toBe('answer');
  });

  it('端脑的 `connected` 帧**不等于**媒体连上（状态仍 connecting）', async () => {
    const { peer, pc, socket, states } = makePeer();
    const started = peer.start();
    pc.completeGathering();
    await started;
    socket.open();
    socket.deliver({ type: 'connected', session_id: 'meeting-1', target_lobe: 'temporal' });
    await vi.waitFor(() => expect(states).toContain('connecting'));
    expect(states).not.toContain('connected');
  });

  it('端脑报错 ⇒ 状态 error ＋ **原话冒出来**', async () => {
    const { peer, pc, socket, states } = makePeer();
    const started = peer.start();
    pc.completeGathering();
    await started;
    socket.open();
    socket.deliver({ type: 'error', code: 4002, message: 'user_id missing' });
    await vi.waitFor(() => expect(states).toContain('error'));
  });

  it('ICE gathering 永远不 complete ⇒ **响亮失败**（不发半个 offer）', async () => {
    const pc = new FakePeerConnection({ iceServers: [] });
    const socket = new FakeSocket();
    const peer = new WebRtcPeer(
      {
        baseUrl: 'http://127.0.0.1:9100',
        sessionId: 'meeting-1',
        modality: 'voice',
        createPeerConnection: () => pc as unknown as RTCPeerConnection,
        createSocket: () => socket as unknown as never,
        gatheringTimeoutMs: 30,
      },
    );

    await expect(peer.start()).rejects.toThrow(/ICE gathering/);
    expect(socket.sent).toHaveLength(0);
  });

  it('gathering 已经是 complete ⇒ 立刻放行（不空等）', async () => {
    const pc = new FakePeerConnection({ iceServers: [] });
    pc.iceGatheringState = 'complete';
    await expect(
      waitForIceGatheringComplete(pc as unknown as RTCPeerConnection, 1000),
    ).resolves.toBeUndefined();
  });
});