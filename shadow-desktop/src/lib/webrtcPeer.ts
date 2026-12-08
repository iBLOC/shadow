/**
 * 标准 WebRTC 客户端 —— **浏览器原生 `RTCPeerConnection`**。
 *
 * ⚠️ **为什么是浏览器原生**（2026-12-08，标准 WebRTC 那一刀的下一刀）——
 * ⇒ ⇒ 桌面端是 Tauri ⇒ ⇒ WebView 里**就有** `RTCPeerConnection` ⇒ ⇒
 * ⇒ ⇒ **零新依赖**就能当标准端点 ⇒ ⇒ 这正是用户说的「web 那一路」。
 * ⇒ ⇒ 移动端那一路用 `flutter_webrtc`（自带 libwebrtc），ESP32 那一路用
 * ⇒ ⇒ Espressif 的标准栈 ⇒ ⇒ **三端同协议**，脑侧只当一个标准端点。
 *
 * ⚠️ **非 trickle ICE** —— 发 offer 之前**必须等 ICE gathering complete**
 * ⇒ ⇒ 候选**内嵌在 SDP 里** ⇒ ⇒ 对端不必另收 candidate 帧 ⇒ ⇒ 颞叶那一侧
 * ⇒ ⇒ 的 answer 也是这么产的 ⇒ ⇒ **双向都不 trickle**。
 *
 * ⚠️ **信令面** —— 端脑的真实路由是
 * ⇒ ⇒ `GET /api/webrtc/{modality}/sessions/{sessionId}/ws`
 * ⇒ ⇒ （**不是** `/api/sessions/{id}/ws` —— 2026-11-23 那条腿就是接错了
 * ⇒ ⇒ 那个地址才被判死的）。
 */

export type PeerModality = 'text' | 'voice' | 'video';

export type PeerState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'closed'
  | 'error';

/** 端脑的 `SignalingMessage`（`#[serde(tag = "type")]`）那一族。 */
export interface SignalingFrame {
  type: 'offer' | 'answer' | 'ice_candidate' | 'connected' | 'disconnected' | 'error';
  session_id?: string;
  modality?: PeerModality;
  sdp?: string;
  candidate?: string;
  sdp_mid?: string | null;
  sdp_m_line_index?: number | null;
  target_lobe?: string;
  code?: number;
  message?: string;
}

/** 只用到的 WebSocket 面（测试里用替身）。 */
export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
}

export interface WebRtcPeerOptions {
  /** 端脑基地址（`http://…` 或 `https://…`）⇒ ⇒ ws 地址由它推。 */
  baseUrl: string;
  /** 会话 id —— **多设备同会话**时，各设备用**同一个**。 */
  sessionId: string;
  modality?: PeerModality;
  /** ICE 服务器（默认空 —— 局域网/本机只需要 host 候选）。 */
  iceServers?: RTCIceServer[];
  /** 构造 `RTCPeerConnection`（测试注入替身）。 */
  createPeerConnection?: (config: RTCConfiguration) => RTCPeerConnection;
  /** 构造 WebSocket（测试注入替身）。 */
  createSocket?: (url: string) => SocketLike;
  /** 等 ICE gathering 的上限（毫秒）—— 到了就**响亮失败**，不假装成功。 */
  gatheringTimeoutMs?: number;
}

export interface WebRtcPeerEvents {
  onState?: (state: PeerState, detail?: string) => void;
  onRemoteTrack?: (track: MediaStreamTrack) => void;
  onLog?: (line: string) => void;
}

const DEFAULT_GATHERING_TIMEOUT_MS = 5000;

/** 端脑的 WebRTC 信令地址。 */
export function signalingUrl(baseUrl: string, sessionId: string, modality: PeerModality): string {
  const wsBase = baseUrl.replace(/^http/, 'ws').replace(/\/$/, '');
  return `${wsBase}/api/webrtc/${modality}/sessions/${encodeURIComponent(sessionId)}/ws`;
}

/**
 * 等 ICE gathering **complete** —— 候选内嵌在 SDP 里（**非 trickle**）。
 *
 * ⚠️ **超时就响亮失败** —— 发一个**候选不全**的 offer 出去 ⇒ ⇒ 对端可能永远
 * ⚠️ ⇒ ⇒ 连不上 ⇒ ⇒ 而错误会被埋成「连不上」⇒ ⇒ 不许假装成功。
 */
export function waitForIceGatheringComplete(
  pc: RTCPeerConnection,
  timeoutMs: number = DEFAULT_GATHERING_TIMEOUT_MS,
): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (timer !== undefined) clearInterval(timer);
      if (timeout !== undefined) clearTimeout(timeout);
      pc.removeEventListener?.('icegatheringstatechange', onChange);
    };
    const finish = (ok: boolean, why?: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (ok) {
        resolve();
      } else {
        reject(new Error(why ?? 'ICE gathering 超时'));
      }
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish(true);
    };
    pc.addEventListener?.('icegatheringstatechange', onChange);
    // ⚠️ **轮询兜底** —— 有些实现（headless／测试替身）**不派发**那个事件。
    timer = setInterval(onChange, 50);
    timeout = setTimeout(() => {
      finish(false, `ICE gathering ${timeoutMs}ms 内没 complete（现在是 ${pc.iceGatheringState}）`);
    }, timeoutMs);
    onChange();
  });
}

export class WebRtcPeer {
  private readonly opts: WebRtcPeerOptions;
  private readonly events: WebRtcPeerEvents;
  private pc: RTCPeerConnection | null = null;
  private socket: SocketLike | null = null;
  private state: PeerState = 'idle';

  constructor(opts: WebRtcPeerOptions, events: WebRtcPeerEvents = {}) {
    this.opts = opts;
    this.events = events;
  }

  get currentState(): PeerState {
    return this.state;
  }

  private setState(state: PeerState, detail?: string) {
    this.state = state;
    this.events.onState?.(state, detail);
  }

  private log(line: string) {
    this.events.onLog?.(line);
  }

  /** 端脑那条 WebSocket 地址（多设备同会话 ⇒ **同一个 sessionId**）。 */
  get url(): string {
    return signalingUrl(this.opts.baseUrl, this.opts.sessionId, this.opts.modality ?? 'voice');
  }

  /**
   * 起一条标准 PeerConnection，并把 **offer**（含全部 ICE 候选）发给端脑。
   *
   * ⇒ ⇒ 返回时 **offer 已经发出**（不是「开始建」）。
   */
  async start(): Promise<void> {
    const modality = this.opts.modality ?? 'voice';
    const pc = this.opts.createPeerConnection
      ? this.opts.createPeerConnection({ iceServers: this.opts.iceServers ?? [] })
      : new RTCPeerConnection({ iceServers: this.opts.iceServers ?? [] });
    this.pc = pc;
    // ⚠️ **收发都要** —— 上行是麦克风，下行是 agent 的话。
    pc.addTransceiver('audio', { direction: 'sendrecv' });
    pc.ontrack = (ev: RTCTrackEvent) => {
      this.events.onRemoteTrack?.(ev.track);
    };

    const offerSdp = await this.buildOfferWithCandidates(pc);

    const socket = this.opts.createSocket
      ? this.opts.createSocket(this.url)
      : (new WebSocket(this.url) as unknown as SocketLike);
    this.socket = socket;
    socket.onmessage = (ev: { data: unknown }) => {
      this.onMessage(ev.data);
    };
    socket.onerror = () => {
      this.setState('error', 'WebSocket 出错');
    };
    socket.onclose = () => {
      if (this.state !== 'error') this.setState('closed');
    };
    socket.onopen = () => {
      // ⚠️ **offer 帧的形状与端脑的 `SignalingMessage::Offer` 逐字对齐**
      // ⚠️ ⇒ ⇒ `session_id` 与 `modality` **必填** ⇒ ⇒ 缺一个就 serde 失败。
      socket.send(
        JSON.stringify({
          type: 'offer',
          session_id: this.opts.sessionId,
          modality,
          sdp: offerSdp,
        }),
      );
      this.setState('connecting');
    };
  }

  /** createOffer ＋ setLocalDescription ＋ **等 gathering complete**。 */
  private async buildOfferWithCandidates(pc: RTCPeerConnection): Promise<string> {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(
      pc,
      this.opts.gatheringTimeoutMs ?? DEFAULT_GATHERING_TIMEOUT_MS,
    );
    const sdp = pc.localDescription?.sdp;
    if (!sdp) throw new Error('localDescription 为空 —— offer 造不出来');
    return sdp;
  }

  private onMessage(raw: unknown) {
    let frame: SignalingFrame;
    try {
      frame = JSON.parse(String(raw)) as SignalingFrame;
    } catch (e) {
      this.setState('error', `信令帧不是 JSON：${String(e)}`);
      return;
    }
    this.log(`收到信令帧 ${frame.type}`);
    switch (frame.type) {
      case 'answer': {
        if (!frame.sdp) {
          this.setState('error', 'answer 帧里没有 sdp');
          return;
        }
        void this.pc
          ?.setRemoteDescription({ type: 'answer', sdp: frame.sdp })
          .then(() => this.setState('connected'))
          .catch((e: unknown) => this.setState('error', `setRemoteDescription 失败：${String(e)}`));
        return;
      }
      case 'connected':
        // ⚠️ 端脑先发 `connected`（它已经把 offer 转给叶区了）⇒ ⇒ 媒体可能
        // ⚠️ ⇒ ⇒ 还没到 ⇒ ⇒ **别在这里宣布连上** ⇒ ⇒ 连上以 answer 落地为准。
        this.log(`端脑已接单，目标叶区：${frame.target_lobe ?? '(未给)'}`);
        return;
      case 'ice_candidate':
        // ⚠️ **非 trickle** ⇒ ⇒ 候选**内嵌在 SDP 里** ⇒ ⇒ 这一帧不该来。
        this.log('收到 ice_candidate 帧（本链路是非 trickle，候选应当已在 SDP 里）');
        return;
      case 'error':
        this.setState('error', frame.message ?? `端脑报错 ${frame.code ?? '(无码)'}`);
        return;
      case 'disconnected':
        this.setState('closed');
        return;
      default:
        this.log(`未知信令帧：${String((frame as { type: string }).type)}`);
    }
  }

  close() {
    try {
      this.socket?.close();
    } catch {
      /* 关掉就好 */
    }
    try {
      this.pc?.close();
    } catch {
      /* 关掉就好 */
    }
    this.setState('closed');
  }
}