export interface DiscoveredDevice {
  id: string;
  name: string;
  type: 'agent' | 'engine' | 'router';
  capabilities: DeviceCapability[];
  host: string;
  port: number;
  version?: string;
  lastSeen: string;
  metadata?: Record<string, unknown>;
}

export type DeviceCapability = 'llm' | 'tts' | 'asr' | 'vad';

export interface DiscoveryClientOptions {
  baseUrl?: string;
}

export class DiscoveryClient {
  private baseUrl: string;

  constructor(options: DiscoveryClientOptions = {}) {
    this.baseUrl = options.baseUrl || 'http://localhost:8082';
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  private async request<T>(
    endpoint: string,
    options: globalThis.RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json();
  }

  async startDiscovery(): Promise<void> {
    await this.request('/api/discovery/start', { method: 'POST' });
  }

  async stopDiscovery(): Promise<void> {
    await this.request('/api/discovery/stop', { method: 'POST' });
  }

  async getDiscoveredDevices(): Promise<DiscoveredDevice[]> {
    return this.request<DiscoveredDevice[]>('/api/discovery/devices');
  }

  async listAllDiscovered(): Promise<DiscoveredDevice[]> {
    return this.request<DiscoveredDevice[]>('/api/discovery/list');
  }

  async broadcastDiscovery(): Promise<void> {
    await this.request('/api/discovery/broadcast', { method: 'POST' });
  }

  /**
   * 探测某个对端**通不通**（可达性）—— ⚠️ **不是**「模型已就绪」。
   *
   * ⚠️ `/health` 答 healthy **不代表权重已加载**（2026-12-13 实测：
   * 答 healthy 时权重还没装进去）⇒ ⇒ 「面通」≠「模型可服务」
   * ⇒ ⇒ 这一发的结果只许说「那个口上有人应答」，**不许**说「可以服务」。
   *
   * ⇒ ⇒ 「模型已就绪／可以服务」只认**引擎自报的生效档**
   * （`/v1/accel/status` 的 `engine_effective` 栏，**按槽**）。
   */
  async testConnection(host: string, port: number): Promise<boolean> {
    try {
      const response = await fetch(`http://${host}:${port}/health`, {
        method: 'GET',
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

export const discoveryClient = new DiscoveryClient();