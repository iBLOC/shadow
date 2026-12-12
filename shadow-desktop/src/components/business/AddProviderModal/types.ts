export interface ModelProvider {
  id: string;
  name: string;
  provider_type: string;
  api_base: string | null;
  api_key: string | null;
  enabled: boolean;
  models: LLMModel[];
  created_at: string;
  updated_at: string;
}

export interface LLMModel {
  id: string;
  provider_id: string;
  name: string;
  model_id: string;
  model_type: string;
  /**
   * **能力标注**（llm / asr / tts / embedding / vision / rerank / …）。
   *
   * ⚠️ 这个字段**运行时就在**（大脑目录给的那份），但类型里原来没声明
   * ⇒ ⇒ 谁读它都得先 cast ⇒ ⇒ 「分档默认模型」那张卡只能靠猜。
   * ⚠️ 两种形状都可能有：**单个** `capability`（目录那份）与
   * **数组** `capabilities`（大脑自己那份）⇒ ⇒ 两个都留着。
   */
  capability?: string;
  capabilities?: string[];
  context_length: number | null;
  /**
   * **输入模态**（`text` / `image` / `audio` / `video` / `pdf`）—— 端脑读面
   * 算出来的（上游 → 出厂清单 → 兜底 `text`）。
   */
  input_modalities?: string[];
  /** 这份模态**从哪来**（`upstream` / `catalog` / `default`）。 */
  input_modalities_source?: string;
  /**
   * ⚠️ **官方模型卡说的输入模态**（**模型卡真相**那一轴，2026-12-12）—— 与
   * `input_modalities`（**部署真相**）是**两条轴**。
   *
   * ⚠️ 本地那条 `embeddinggemma-2` 官方卡逐字吃**四模态**（text / image /
   * audio / video），而**本机这一条的实现**只吃文本 ⇒ ⇒ **两列都在**才说得清。
   *
   * ⚠️ **空 ＝ 官方文档里没登记**（**不是**「只能吃文本」）⇒ ⇒ 界面不画。
   */
  documented_input_modalities?: string[];
  /** 模型卡那一列**出自哪份官方文档**（官方文档地址）。 */
  documented_input_modalities_doc?: string;
  supports_vision: boolean;
  supports_function_calling: boolean;
  enabled: boolean;
  is_default: boolean;
}

export interface ProviderTypeOption {
  id: string;
  name: string;
  color: string;
}

export interface ProviderFormData {
  name: string;
  provider_type: string;
  api_base: string;
  api_key: string;
  enabled: boolean;
}

export interface AddProviderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (provider?: ModelProvider) => void;
  onSave?: (data: ProviderFormData) => Promise<void>;
  providerTypes?: ProviderTypeOption[];
  defaultApiBase?: Record<string, string>;
}
