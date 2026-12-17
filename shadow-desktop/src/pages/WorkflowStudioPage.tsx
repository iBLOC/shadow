import { NativeSelect } from '../components/ui/native-select';
// 顶叶 Workflow Studio — 工作流编排画布。
//
// ⚠️ **canonical 是大脑**（2026-11-27 这一刀）：节点种类与参数**由大脑导出**
//   （GET /api/flows/schema）⇒ ⇒ 客户端**不许**另抄一份 kind 清单。
//
//   ⚠️ **以前这页抄错了**（这一刀撞出来的事实）：它抄的是 **parietal 那一族**
//   （source／transform／agent／sink／rule）⇒ ⇒ 那是 2026-09-25
//   「workflow schema 迁往 encephalon」那一次搬家**之前**的东西
//   ⇒ ⇒ 与服务端那 16 种**零重叠**⇒ ⇒ **用户画的图服务端根本不认**
//   ⇒ ⇒ 而且它只存 localStorage ⇒ ⇒ **从不调 /api/flows**
//   ⇒ ⇒ 作者面那一格**是空的**（服务端那 15 种能跑的节点，用户一个也画不出来）。
//
// 设计哲学（与拒 qiankun 同源）：
// - 零第三方画布依赖（不用 reactflow/dagre，~150KB）——自研
//   pointer-event 拖拽 + SVG 连线，v1 够用且完全可控。
// - **真相源只有一处**：kind 与参数从大脑读 ⇒ ⇒ 大脑加一种节点，这里自动多一个按钮。
// - localStorage 只当**草稿缓存**（离线也能改）⇒ ⇒ 真图存在大脑（POST /api/flows）。
// - 连线规则：单向；环会在存之前被客户端 DFS 拦下。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Play, Save, Trash2, Upload, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  encephalonClient,
  type FlowDefinition,
  type FlowKindSpec,
  type FlowParamSpec,
  type FlowSchema,
} from '@/lib/encephalonClient'

interface EditorNode {
  id: string
  /** **canonical 的 kind 名**（大脑给的，逐字照抄）。 */
  kind: string
  x: number
  y: number
  /** 这个 kind 的配置（**住在节点的 type 那一格**）。 */
  params: Record<string, unknown>
  /** 节点级参数（timeout_ms／retry）—— **住在 FlowNode.params 那一格**。 */
  policy: Record<string, unknown>
}

interface EditorEdge {
  from: string
  to: string
  /**
   * **分支绑定** —— condition 节点的出边可以绑定一个分支标签；
   * `null`／缺席 = 兜底（catch-all，⟪build.rs⟫ 那侧「没有标签 ⇒ 兜底那一支」）。
   *
   * ⚠️ **这一格以前压根不存在**（2026-11-29 这一刀撞出来的事实）：
   *   服务端 ⟪validate.rs⟫ 判「condition 声明的每一个分支标签必须有一条
   *   绑定它的出边」（⟪UnboundBranchLabel⟫）⇒ ⇒ 而画布**结构性**画不出合法图
   *   （⟪buildFlowDefinition⟫ 把 ⟪branch⟫ 写死成 ⟪null⟫）⇒ ⇒ 用户画得出
   *   condition，存出去必定 422，**且画面上没有任何一处能修它**
   *   ⇒ ⇒ 「能画／能存／能跑」三格中的第二格是空的（承 㤢⑵「UI 每一格许诺都要有尺子」）。
   */
  branch?: string | null
}

const NODE_W = 176
const NODE_H = 64

/** 节点卡片的颜色 —— 按 kind 名散列（**不按一份硬编码表** ⇒ ⇒ 大脑加一种节点也有颜色）。 */
const KIND_PALETTE = [
  'border-blue-500/60 bg-blue-500/10',
  'border-amber-500/60 bg-amber-500/10',
  'border-violet-500/60 bg-violet-500/10',
  'border-green-500/60 bg-green-500/10',
  'border-rose-500/60 bg-rose-500/10',
  'border-cyan-500/60 bg-cyan-500/10',
]

function kindColor(kind: string): string {
  let h = 0
  for (let i = 0; i < kind.length; i++) h = (h * 31 + kind.charCodeAt(i)) >>> 0
  return KIND_PALETTE[h % KIND_PALETTE.length]
}

/** 一枚 flow id（uuid v4 形状）。 */
function newFlowId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16)
    const v = ch === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * 一种节点**新建时**的默认配置（照着大脑给的目录填）。
 * ⚠️ **可选的数字不许预填 0** —— 大脑那侧 `timeout_ms: Option<u64>`，
 *   「键缺席」与「键存在且为 0」是**两格**（⟪build.rs⟫ 把 0 读成 `Some(0)`
 *   ⇒ ⇒ 每次派发**立即超时**）⇒ ⇒ 「用户没填」被说成「用户填了 0」就是
 *   失败长得像成功 ⇒ ⇒ 可选数字**留空**；必填才填 0 让键存在。
 */
function defaultParams(spec: FlowKindSpec): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const p of spec.params) {
    if (p.default !== undefined) {
      out[p.name] = p.default
      continue
    }
    switch (p.ty) {
      case 'number':
        if (p.required) out[p.name] = 0
        break
      case 'bool':
        out[p.name] = false
        break
      case 'list':
        out[p.name] = []
        break
      case 'json':
        out[p.name] = {}
        break
      case 'enum':
        out[p.name] = p.values?.[0] ?? ''
        break
      default:
        out[p.name] = ''
    }
  }
  return out
}

/** 画成一行文本（json／list 那两族用）。 */
function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  // ⚠️ **list 的往返口径**：字符串数组画成「每行一项」⇒ ⇒ 编辑时看到的
  //   就是服务端存的那几行（而不是一行 JSON 数组）⇒ ⇒ 从Text 再读回同一形状。
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
    return value.join('\n')
  }
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

/**
 * 一行文本 ⇒ 该类型的值。
 * ⚠️ **解析不了就原样留着** —— 打字中途的半截 JSON 是常态，敲键不许报错；
 *   但**存之前**被 ⟪paramShapeErrors⟫ 拦下（「能编辑」与「能存」是两格）。
 * ⚠️ **list 有两读法**：JSON 数组，或**每行一项**（以前只有 JSON ——
 *   写「a\\nb」会被存成一整条字符串 ⇒ ⇒ 服务端去报错，用户白折腾）。
 */
function fromText(ty: string, text: string): unknown {
  if (ty === 'number') {
    // ⚠️ **留空 = 没填 ≠ 0** —— 「键缺席」与「键存在且为 0」在大脑那侧是
    //   两格（⟪build.rs⟫ 把 0 读成 `Some(0)` ⇒ ⇒ 立即超时）⇒ ⇒ 清空字段
    //   必须回到「没填」，而不是静默存成 0。
    if (text.trim() === '') return undefined
    const n = Number(text)
    return Number.isFinite(n) ? n : text
  }
  if (ty === 'json' || ty === 'list') {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = undefined
    }
    if (ty === 'json') return parsed === undefined ? text : parsed
    if (Array.isArray(parsed)) return parsed
    // JSON 解析成功但不是数组（如 {"a":1}）⇒ ⇒ 原样留着，存之前形状判住。
    if (parsed !== undefined && typeof parsed === 'object') return parsed
    return text
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s !== '')
  }
  return text
}

/**
 * 每一类型要什么形状；对 ⇒ null，不对 ⇒ **原话**（同一句话喂 inline 提示
 * 与存之前的守卫 ⇒ ⇒ 两处说的是同一件事，不会各说各话）。
 * ⚠️ **原话不走 i18n**：这是技术形状描述，照 ⟪ArtifactImageTile⟫ 的先例
 *   （「取不回」的原因原样落在界面上）——键版欠到 i18n 文件收口再补。
 */
function shapeOf(ty: string, value: unknown): string | null {
  if (value === undefined || value === null) return null // 没填 ⇒ 不判
  if (ty === 'number') return Number.isFinite(Number(value)) ? null : '要是一个数字'
  if (ty === 'json') {
    if (typeof value === 'object') return null
    try {
      const parsed = JSON.parse(String(value))
      return parsed !== null && typeof parsed === 'object' ? null : '要合法 JSON（对象或数组）'
    } catch {
      return '要合法 JSON（对象或数组）'
    }
  }
  if (ty === 'list') {
    return Array.isArray(value) ? null : '要数组：JSON 数组或每行一项'
  }
  return null
}

/**
 * ⚠️ **「必填而没填」也是一格形状** —— 必填的数字被清空 ⇒ 键消失 ⇒ 服务端
 * 存时 422，而字段一直显示 `*` ⇒ ⇒ 又是「失败长得像成功」。可选的没填是
 * 正当的三值语义（缺席 ≠ 0，见 㤢⑲），所以这一格只判**必填**。
 * ⚠️ **「留空」就是「没填」，对每一类型都成立** —— 数字清空回到
 * ⟪undefined⟫（⑲），而字符串清空是 `''`：⟪shapeOf⟫ 没有字符串分支 ⇒ ⇒
 * 必填字符串留空一路放行 ⇒ ⇒ 存得进去、跑的时候空模板**失败长得像成功**
 * （真目录里 ⟪s("model")⟫／⟪s("query_template")⟫ 都是必填字符串）。
 * ⚠️ **可选的空串不许误判** —— 以前清空一个可选 json 字段会撞
 * 「要合法 JSON」⇒ ⇒ 正当的「没填」被拦成「形状不对」（真撞见台账 㤢⑵）。
 * ⚠️ **同一句话喂两处**：inline 提示与存前守卫都走它（「能编辑」与「能存」
 * 不许各说各话 —— 承 㤨④④）。
 */
function paramError(p: FlowParamSpec, value: unknown): string | null {
  const unfilled = value === undefined || (typeof value === 'string' && value.trim() === '')
  if (unfilled) return p.required ? '必填，不能留空' : null
  return shapeOf(p.ty, value)
}

/**
 * **存之前**把整张图所有节点的参数＋policy 形状判住 ⇒ ⇒ 不合法就不 POST
 * (以前只有服务端 422 才说真话 ⇒ ⇒ 用户存一次撞一次墙)。
 */
function paramShapeErrors(
  nodes: EditorNode[],
  kinds: FlowKindSpec[],
  nodeParams: FlowParamSpec[],
): string[] {
  const bad: string[] = []
  for (const n of nodes) {
    const spec = kinds.find((k) => k.kind === n.kind)
    if (!spec) continue
    for (const p of spec.params) {
      const why = paramError(p, n.params[p.name])
      if (why) bad.push(`${n.id} · ${p.name}：${why}`)
    }
    for (const p of nodeParams) {
      const why = paramError(p, n.policy?.[p.name])
      if (why) bad.push(`${n.id} · ${p.name}：${why}`)
    }
  }
  return bad
}

/**
 * condition 节点**声明**的分支标签 —— list（目录里的形状）或每行一条文本
 * （textarea 那一族的读法）**都认**（承「元数据两读法都要认」那一族）。
 */
function branchLabelsOf(node: EditorNode): string[] {
  const raw = node.params.branches
  const items = Array.isArray(raw) ? raw : String(raw ?? '').split('\n')
  return items.map((v) => String(v).trim()).filter((v) => v !== '')
}

/**
 * **服务端判住的那一格，客户端存之前必须也判住** —— condition 声明的每一个
 * 分支标签必须有一条出边绑定它（⟪validate.rs⟫ ⟪UnboundBranchLabel⟫）⇒ ⇒
 * 以前画布没有这一格 ⇒ ⇒ 「画得出来、存不进去」。
 *
 * ⚠️ **同一句话喂两处**：属性面板的 inline 提示与存前的横幅都走它
 * （承 㤢⑵「能编辑」与「能存」不许各说各话）。
 */
export function unboundBranchErrors(
  nodes: EditorNode[],
  edges: EditorEdge[],
): { label: string; why: string }[] {
  const bad: { label: string; why: string }[] = []
  for (const n of nodes) {
    if (n.kind !== 'condition') continue
    for (const label of branchLabelsOf(n)) {
      if (!edges.some((e) => e.from === n.id && e.branch === label)) {
        bad.push({ label, why: `分支「${label}」没有连线绑定（${n.id}）` })
      }
    }
  }
  return bad
}

/**
 * ⚠️ **「留空」在 wire 上就是「没填」** —— 承 㤢⑲「没填 ≠ 填 0」（⟪withParam⟫
 * 清空 ⇒ 删键）：数字清空键已经消失；字符串清空是 `''` —— 键存在本身被
 * 服务端读到（⟪build.rs⟫ 把 `""` 读成有值 ⇒ ⇒ 「没填」被存成「填了空」）。
 * ⟪paramError⟫ 存前拦**必填**的空；可选的空在这里**换成缺席** ⇒ ⇒ 三值语义
 * 在字符串那一格也成立。
 */
function dropBlank(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && v.trim() === '') continue
    out[k] = v
  }
  return out
}

/** 画布 ⇒ **服务端形状**的 flow 定义。 */
export function buildFlowDefinition(
  id: string,
  name: string,
  schema: FlowSchema,
  nodes: EditorNode[],
  edges: EditorEdge[],
): FlowDefinition {
  return {
    id,
    name,
    version: '0.1.0',
    schema_version: schema.schema_version,
    description: null,
    inputs: [],
    outputs: [],
    variables: [],
    nodes: nodes.map((n) => ({
      id: n.id,
      type: { type: n.kind, ...dropBlank(n.params) },
      title: null,
      description: null,
      position: { x: n.x, y: n.y },
      params: dropBlank(n.policy),
      outputs: [],
    })),
    edges: edges.map((e) => ({
      from: e.from,
      to: e.to,
      when: null,
      // ⚠️ **这一格以前写死 null** ⇒ ⇒ condition 图必定 422（见 EditorEdge 注释）。
      branch: e.branch ?? null,
      to_port: null,
    })),
    metadata: { tags: [], created_by: null, provenance: null },
  }
}

/** **服务端形状**的 flow 定义 ⇒ 画布（导入用）。 */
export function parseFlowDefinition(raw: unknown): { nodes: EditorNode[]; edges: EditorEdge[] } {
  const def = (raw ?? {}) as { nodes?: unknown[]; edges?: unknown[] }
  const nodes: EditorNode[] = (def.nodes ?? []).map((item, i) => {
    const n = (item ?? {}) as {
      id?: string
      type?: Record<string, unknown>
      params?: Record<string, unknown>
      position?: { x?: number; y?: number }
    }
    const type = n.type ?? {}
    const kind = typeof type.type === 'string' ? type.type : 'unknown'
    const params: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(type)) {
      if (k !== 'type') params[k] = v
    }
    return {
      id: n.id ?? 'n' + i,
      kind,
      x: n.position?.x ?? 60 + (i % 4) * 220,
      y: n.position?.y ?? 60 + Math.floor(i / 4) * 140,
      params,
      policy: n.params ?? {},
    }
  })
  const edges: EditorEdge[] = (def.edges ?? []).map((item) => {
    // ⚠️ **branch 那一格也要抄回来** —— 否则导入一张合法图再存，绑定丢了 ⇒
    //   「导入能读、再存就坏」（同一份形状读一半＝第二份真相源的另一面）。
    const e = (item ?? {}) as { from?: string; to?: string; branch?: string | null }
    return { from: e.from ?? '', to: e.to ?? '', branch: e.branch ?? null }
  })
  return { nodes, edges }
}

function detectCycle(nodes: string[], edges: EditorEdge[]): boolean {
  const adj = new Map<string, string[]>()
  nodes.forEach((n) => adj.set(n, []))
  edges.forEach((e) => adj.get(e.from)?.push(e.to))
  const grey = new Set<string>()
  const black = new Set<string>()
  let cyclic = false
  const visit = (n: string) => {
    if (cyclic || black.has(n)) return
    if (grey.has(n)) {
      cyclic = true
      return
    }
    grey.add(n)
    adj.get(n)?.forEach((to) => visit(to))
    grey.delete(n)
    black.add(n)
  }
  nodes.forEach((n) => visit(n))
  return cyclic
}

export function WorkflowStudioPage() {
  const { t } = useTranslation()
  const [name, setName] = useState('my-workflow')
  const [nodes, setNodes] = useState<EditorNode[]>([])
  const [edges, setEdges] = useState<EditorEdge[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [connectFrom, setConnectFrom] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [okMsg, setOkMsg] = useState('')
  /**
   * **读不到 ≠ 没有 / 写不进 ≠ 写进了** —— 存档读写失败的原因（原文）。
   *
   * ⚠️ 以前这里是两个**空 catch**：读失败 ⇒ 「无存档 — 空画布」；
   * 写失败（配额满）⇒ 「静默」⇒ ⇒ 两个方向都被说成了「成功」。
   */
  const [storageError, setStorageError] = useState<string | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null)

  // ── canonical：节点目录（大脑给的） ──────────────────────────────────
  const [schema, setSchema] = useState<FlowSchema | null>(null)
  const [schemaError, setSchemaError] = useState<string | null>(null)
  const [droppedKinds, setDroppedKinds] = useState<string[]>([])
  // ⚠️ **「大脑已停用」单独一格**（2026-11-27 第四刀）—— 它与「大脑不认」
  //   是**两件不同的事** ⇒ ⇒ 提示也不许混成一句。
  const [retiredKinds, setRetiredKinds] = useState<string[]>([])

  const loadSchema = useCallback(async () => {
    setSchemaError(null)
    try {
      setSchema(await encephalonClient.getFlowSchema())
    } catch (e) {
      // ⚠️ **读不到 ≠ 没有** ⇒ ⇒ 不许回落成一份硬编码清单
      //   （回落 = 客户端又抄了一份 kind 清单 ⇒ ⇒ 真相源裂成两半）。
      setSchema(null)
      setSchemaError(
        t('workflowStudio.schemaLoadFailed') + ' ' + (e instanceof Error ? e.message : String(e)),
      )
    }
  }, [t])

  useEffect(() => {
    void loadSchema()
  }, [loadSchema])

  // ── 草稿缓存（localStorage） ───────────────────────────────────────
  const storageKey = 'shadow.workflow.' + name
  const draftLoaded = useRef<string | null>(null)

  useEffect(() => {
    // ⚠️ **等目录到位再开草稿** ⇒ ⇒ 否则分不清哪些 kind 大脑还认
    //   （老草稿里可能有 parietal 那一族 ⇒ ⇒ 服务端不认）。
    if (!schema) return
    if (draftLoaded.current === storageKey) return
    draftLoaded.current = storageKey
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const data = JSON.parse(raw)
        // ⚠️ **两族分开**（2026-11-27 第四刀）：
        //   · 「大脑不认」＝ 目录里**压根没有**这一种（老画布抄的那一族）；
        //   · 「大脑已停用」＝ 目录里**有**，但 available 为假（大脑**有意**
        //     不提供它 ⇒ ⇒ 画出来必定编不出来）。
        //   ⇒ ⇒ 两者都丢，但**说法必须不一样**（否则用户以为是自己写错了图）。
        const known = new Set(schema.kinds.map((k) => k.kind))
        const retired = new Set(
          schema.kinds.filter((k) => k.available === false).map((k) => k.kind),
        )
        const loaded: EditorNode[] = (data.nodes ?? []).map(
          (n: EditorNode, i: number) => ({
            id: n.id ?? 'n' + i,
            kind: n.kind,
            x: n.x ?? 60 + (i % 4) * 220,
            y: n.y ?? 60 + Math.floor(i / 4) * 140,
            params: n.params ?? {},
            policy: n.policy ?? {},
          }),
        )
        const kept = loaded.filter((n) => known.has(n.kind) && !retired.has(n.kind))
        const unknown = loaded.filter((n) => !known.has(n.kind)).map((n) => n.kind)
        const gone = loaded
          .filter((n) => known.has(n.kind) && retired.has(n.kind))
          .map((n) => n.kind)
        setNodes(kept)
        setEdges(
          ((data.edges ?? []) as EditorEdge[]).filter(
            (e) => kept.some((n) => n.id === e.from) && kept.some((n) => n.id === e.to),
          ),
        )
        // ⚠️ **丢掉的要说出来** —— 不许悄悄丢。
        if (unknown.length > 0) setDroppedKinds([...new Set(unknown)])
        if (gone.length > 0) setRetiredKinds([...new Set(gone)])
      }
      setStorageError(null)
    } catch (e) {
      setStorageError(
        t('workflowStudio.loadFailed') + ' ' + (e instanceof Error ? e.message : String(e)),
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, schema])

  const persist = useCallback(
    (n: EditorNode[], e: EditorEdge[]) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ nodes: n, edges: e }))
        setStorageError(null)
      } catch (e) {
        // ⚠️ **写不进 ≠ 写进了** —— 以前这里是空 catch ⇒ ⇒ 配额满时用户
        // 以为改动存下来了（刷新就没了）⇒ ⇒ 现在说「保存失败」＋原因（原文）。
        setStorageError(
          t('workflowStudio.saveFailed') + ' ' + (e instanceof Error ? e.message : String(e)),
        )
      }
    },
    [storageKey, t],
  )

  const updateAll = useCallback(
    (n: EditorNode[], e: EditorEdge[]) => {
      setNodes(n)
      setEdges(e)
      persist(n, e)
    },
    [persist],
  )

  // ── 节点操作 ───────────────────────────────────────────────────────
  const addNode = useCallback(
    (spec: FlowKindSpec) => {
      const id = spec.kind + '-' + Math.random().toString(36).slice(2, 6)
      const node: EditorNode = {
        id,
        kind: spec.kind,
        x: 80 + Math.random() * 320,
        y: 80 + Math.random() * 200,
        params: defaultParams(spec),
        policy: {},
      }
      updateAll([...nodes, node], edges)
      setSelected(id)
    },
    [nodes, edges, updateAll],
  )

  const removeNode = useCallback(
    (id: string) => {
      updateAll(
        nodes.filter((n) => n.id !== id),
        edges.filter((e) => e.from !== id && e.to !== id),
      )
      setSelected(null)
      if (connectFrom === id) setConnectFrom(null)
    },
    [nodes, edges, updateAll, connectFrom],
  )

  /**
   * 写一格参数。**undefined 是「清空」那一格** ⇒ ⇒ 那一格**不许留在存出的形状里**：
   * ⟪'temperature' in obj⟫ 对值为 undefined 的键仍为真 ⇒ ⇒ 「键存在」本身就被服务端
   * 读到（⟪build.rs⟫ 把 0 读成 `Some(0)` 是同一族）⇒ ⇒ 清空必须**删键**，不是写 undefined。
   */
  const withParam = (base: Record<string, unknown>, name: string, value: unknown) => {
    const out = { ...base }
    if (value === undefined) delete out[name]
    else out[name] = value
    return out
  }

  const updateParam = useCallback(
    (id: string, paramName: string, value: unknown) => {
      updateAll(
        nodes.map((n) =>
          n.id === id ? { ...n, params: withParam(n.params, paramName, value) } : n,
        ),
        edges,
      )
    },
    [nodes, edges, updateAll],
  )

  const updatePolicy = useCallback(
    (id: string, paramName: string, value: unknown) => {
      updateAll(
        nodes.map((n) =>
          n.id === id ? { ...n, policy: withParam(n.policy, paramName, value) } : n,
        ),
        edges,
      )
    },
    [nodes, edges, updateAll],
  )

  /**
   * 改一条边的**分支绑定**（空串 = 兜底 ⇒ 存成 ⟪null⟫，⟪build.rs⟫ 那侧
   * 「没有标签 ⇒ 兜底那一支」）。
   */
  const updateEdgeBranch = useCallback(
    (from: string, to: string, branch: string) => {
      updateAll(
        nodes,
        edges.map((e) => (e.from === from && e.to === to ? { ...e, branch: branch || null } : e)),
      )
    },
    [nodes, edges, updateAll],
  )

  // ── 拖拽 ───────────────────────────────────────────────────────────
  const onNodePointerDown = (e: React.PointerEvent, id: string) => {
    const node = nodes.find((n) => n.id === id)
    if (!node || !canvasRef.current) return
    const rect = canvasRef.current.getBoundingClientRect()
    dragRef.current = {
      id,
      dx: e.clientX - rect.left - node.x,
      dy: e.clientY - rect.top - node.y,
    }
    setSelected(id)
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onCanvasPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag || !canvasRef.current) return
    const rect = canvasRef.current.getBoundingClientRect()
    const x = Math.max(0, e.clientX - rect.left - drag.dx)
    const y = Math.max(0, e.clientY - rect.top - drag.dy)
    setNodes((prev) => prev.map((n) => (n.id === drag.id ? { ...n, x, y } : n)))
  }

  const onCanvasPointerUp = useCallback(() => {
    if (dragRef.current) {
      dragRef.current = null
      persist(nodes, edges)
    }
  }, [nodes, edges, persist])

  // ── 连线 ───────────────────────────────────────────────────────────
  const toggleConnect = useCallback(
    (id: string) => {
      if (!connectFrom) {
        setConnectFrom(id)
        return
      }
      if (connectFrom === id) {
        setConnectFrom(null)
        return
      }
      if (edges.some((e) => e.from === connectFrom && e.to === id)) {
        setConnectFrom(null)
        return
      }
      updateAll(nodes, [...edges, { from: connectFrom, to: id }])
      setConnectFrom(null)
    },
    [connectFrom, edges, nodes, updateAll],
  )

  const cyclic = useMemo(
    () => detectCycle(nodes.map((n) => n.id), edges),
    [nodes, edges],
  )

  // ── 存到大脑 / 跑一次 ─────────────────────────────────────────────
  // ⚠️ **id 只生成一次**（一次草稿＝一张图 ⇒ ⇒ 重画不动它的身份）。
  const [flowId] = useState<string>(() => newFlowId())
  const [busy, setBusy] = useState(false)
  const [runResult, setRunResult] = useState<string | null>(null)

  /** 存到大脑 —— **真的 POST /api/flows**（作者面不许只存 localStorage）。 */
  const saveToBrain = useCallback(async (): Promise<boolean> => {
    if (!schema) {
      setError(t('workflowStudio.needSchema'))
      return false
    }
    if (cyclic) {
      setError(t('workflowStudio.errorCycle'))
      return false
    }
    // ⚠️ **存之前形状判住** —— 以前只有服务端 422 才说真话（存一次撞一次墙）；
    //   半截 JSON／非数组的 list 现在当场拦，且**同一句话**喂 inline 提示。
    const badShapes = paramShapeErrors(nodes, schema.kinds, schema.node_params ?? [])
    if (badShapes.length) {
      setError('参数形状不对：' + badShapes.join('；'))
      return false
    }
    // ⚠️ **分支绑定判住** —— 服务端 validate() 判这一格（UnboundBranchLabel），
    //   画布以前没有这一格 ⇒ ⇒ 存一次撞一次 422，而用户**无从修**。
    const badBranches = unboundBranchErrors(nodes, edges)
    if (badBranches.length) {
      setError('分支绑定不完整：' + badBranches.map((b) => b.why).join('；'))
      return false
    }
    setError('')
    try {
      const def = buildFlowDefinition(flowId, name, schema, nodes, edges)
      await encephalonClient.createFlow(def)
      setOkMsg(t('workflowStudio.savedToBrain'))
      return true
    } catch (e) {
      setOkMsg('')
      setError(
        t('workflowStudio.saveToBrainFailed') + ' ' + (e instanceof Error ? e.message : String(e)),
      )
      return false
    }
  }, [schema, cyclic, flowId, name, nodes, edges, t])

  const save = useCallback(async () => {
    setBusy(true)
    try {
      await saveToBrain()
    } finally {
      setBusy(false)
    }
  }, [saveToBrain])

  const run = useCallback(async () => {
    setBusy(true)
    setRunResult(null)
    try {
      // ⚠️ **跑的就是画布上这张图** ⇒ ⇒ 先存再跑（不存就跑 = 跑的是上一张）。
      const saved = await saveToBrain()
      if (!saved) return
      const r = await encephalonClient.runFlow(flowId, {})
      if (r.status === 'paused') {
        setRunResult(r.requestedInput?.message ?? t('workflowStudio.paused'))
      } else if (r.status === 'cancelled') {
        setRunResult(t('workflowStudio.cancelled'))
      } else {
        setRunResult(JSON.stringify(r.outputs, null, 2))
      }
    } catch (e) {
      setRunResult(
        t('workflowStudio.runFailed') + ' ' + (e instanceof Error ? e.message : String(e)),
      )
    } finally {
      setBusy(false)
    }
  }, [saveToBrain, flowId, t])

  // ── 导出 / 导入（服务端形状） ──────────────────────────────────────
  const exportJson = useCallback(() => {
    if (!schema) {
      setError(t('workflowStudio.needSchema'))
      return
    }
    if (cyclic) {
      setError(t('workflowStudio.errorCycle'))
      return
    }
    const def = buildFlowDefinition(flowId, name, schema, nodes, edges)
    const blob = new Blob([JSON.stringify(def, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name + '.workflow.json'
    a.click()
    URL.revokeObjectURL(a.href)
    setOkMsg(t('workflowStudio.exported', { file: name + '.workflow.json' }))
  }, [schema, cyclic, flowId, name, nodes, edges, t])

  const importJson = useCallback(
    (text: string) => {
      try {
        const parsed = parseFlowDefinition(JSON.parse(text))
        updateAll(parsed.nodes, parsed.edges)
        setOkMsg(t('workflowStudio.imported', { count: parsed.nodes.length }))
      } catch (e) {
        setError(String(e))
      }
    },
    [updateAll, t],
  )

  const selectedNode = nodes.find((n) => n.id === selected) ?? null
  const selectedSpec = schema?.kinds.find((k) => k.kind === selectedNode?.kind) ?? null

  return (
    <div className="flex h-full flex-col gap-3 p-2">
      {/* 工具栏 */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <Input
            className="w-48"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('workflowStudio.namePlaceholder')}
            data-testid="workflow-name"
          />
          {/* ⚠️ **只画「可达」的**（2026-11-27 第四刀）—— 大脑把退役的 kind
              仍留在目录里（老图仍要能反序列化）⇒ ⇒ 那一格 available 为假
              ⇒ ⇒ 画出来必定编不出来 ⇒ ⇒ 不给按钮。
              ⚠️ 「缺这一格」当作可达（旧版大脑没这一格 ⇒ ⇒ 不能因为服务端
              没升级就把整块画布清空）。 */}
          {schema?.kinds.filter((k) => k.available !== false).map((k) => (
            <Button
              key={k.kind}
              variant="outline"
              size="sm"
              className="gap-1.5 font-mono"
              onClick={() => addNode(k)}
              data-testid={'workflow-add-' + k.kind}
            >
              <Zap className="h-3.5 w-3.5" />+ {k.kind}
            </Button>
          ))}
          <span className="flex-1" />
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={() => void save()}
            disabled={busy || !schema || nodes.length === 0}
            data-testid="workflow-save"
          >
            <Save className="h-3.5 w-3.5" />
            {t('workflowStudio.saveToBrain')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={() => void run()}
            disabled={busy || !schema || nodes.length === 0}
            data-testid="workflow-run"
          >
            <Play className="h-3.5 w-3.5" />
            {busy ? t('workflowStudio.busy') : t('workflowStudio.run')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={exportJson}
            disabled={nodes.length === 0 || cyclic}
            data-testid="workflow-export"
          >
            {t('workflowStudio.export')}
          </Button>
          <label>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (!f) return
                const reader = new FileReader()
                reader.onload = () => importJson(String(reader.result))
                reader.readAsText(f)
              }}
            />
            <span
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-xs hover:bg-muted"
              data-testid="workflow-import"
            >
              <Upload className="h-3.5 w-3.5" />
              {t('workflowStudio.import')}
            </span>
          </label>
        </CardContent>
      </Card>

      {schemaError && (
        <p className="text-xs text-destructive" role="alert" data-testid="workflow-schema-error">
          {schemaError}
          <button
            className="ml-2 underline"
            onClick={() => void loadSchema()}
            data-testid="workflow-schema-retry"
          >
            {t('workflowStudio.retry')}
          </button>
        </p>
      )}
      {droppedKinds.length > 0 && (
        <p className="text-xs text-destructive" data-testid="workflow-dropped-kinds">
          {t('workflowStudio.droppedKinds', { kinds: droppedKinds.join(', ') })}
        </p>
      )}
      {retiredKinds.length > 0 && (
        <p className="text-xs text-destructive" data-testid="workflow-retired-kinds">
          {t('workflowStudio.retiredKinds', { kinds: retiredKinds.join(', ') })}
        </p>
      )}
      {error && (
        <p className="text-xs text-destructive" role="alert" data-testid="workflow-error">
          {error}
        </p>
      )}
      {storageError && (
        <p className="text-xs text-destructive" role="alert" data-testid="workflow-storage-error">
          {storageError}
        </p>
      )}
      {okMsg && <p className="text-xs text-green-600">{okMsg}</p>}
      {cyclic && (
        <p className="text-xs text-destructive">{t('workflowStudio.cycleDetected')}</p>
      )}
      {runResult && (
        <pre
          className="max-h-64 overflow-auto rounded-md border border-border bg-muted/40 p-3 text-sm"
          data-testid="workflow-run-result"
        >
          {runResult}
        </pre>
      )}

      {/* 画布 + 属性面板 */}
      <div className="flex min-h-0 flex-1 gap-3">
        <div
          ref={canvasRef}
          className="relative min-h-[420px] flex-1 overflow-hidden rounded-lg border border-border bg-grid"
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          data-testid="workflow-canvas"
        >
          {/* SVG 连线层 */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {edges.map((e) => {
              const a = nodes.find((n) => n.id === e.from)
              const b = nodes.find((n) => n.id === e.to)
              if (!a || !b) return null
              const x1 = a.x + NODE_W
              const y1 = a.y + NODE_H / 2
              const x2 = b.x
              const y2 = b.y + NODE_H / 2
              const mx = (x1 + x2) / 2
              return (
                <g key={e.from + '->' + e.to}>
                  <path
                    d={'M ' + x1 + ' ' + y1 + ' C ' + mx + ' ' + y1 + ', ' + mx + ' ' + y2 + ', ' + x2 + ' ' + y2}
                    stroke="currentColor"
                    className="text-muted-foreground"
                    fill="none"
                    strokeWidth={1.5}
                    markerEnd="url(#arrow)"
                  />
                  {/* ⚠️ **绑定的分支标签画在线上** —— 用户得看得见哪条边绑哪个分支
                      （只藏在面板里＝「能改」与「看得见」又是两格）。 */}
                  {e.branch && (
                    <text
                      x={mx}
                      y={(y1 + y2) / 2 - 6}
                      className="fill-muted-foreground font-mono text-[10px]"
                      data-testid={'workflow-edge-label-' + e.from + '-' + e.to}
                    >
                      {e.branch}
                    </text>
                  )}
                  {/* 点击删除边的热区 */}
                  <line
                    x1={x1} y1={y1} x2={x2} y2={y2}
                    stroke="transparent"
                    strokeWidth={12}
                    className="cursor-pointer"
                    onClick={() => updateAll(nodes, edges.filter((x) => x !== e))}
                  />
                </g>
              )
            })}
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" className="fill-muted-foreground" />
              </marker>
            </defs>
          </svg>

          {/* 节点卡片 */}
          {nodes.map((n) => (
            <div
              key={n.id}
              className={cn(
                'absolute flex select-none flex-col justify-center rounded-lg border-2 px-3 py-2 text-xs shadow-sm',
                kindColor(n.kind),
                selected === n.id && 'ring-2 ring-primary',
                connectFrom === n.id && 'ring-2 ring-green-500',
              )}
              style={{ left: n.x, top: n.y, width: NODE_W, minHeight: NODE_H }}
              onPointerDown={(e) => onNodePointerDown(e, n.id)}
              data-testid={'workflow-node-' + n.id}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] text-muted-foreground">{n.id}</span>
                <button
                  className="text-muted-foreground hover:text-destructive"
                  onClick={(ev) => {
                    ev.stopPropagation()
                    removeNode(n.id)
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <span className="font-mono font-medium">{n.kind}</span>
              {/* 连线桩：左入右出 */}
              <button
                className="absolute -right-2 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-border bg-card hover:bg-primary"
                title={t('workflowStudio.connectOut')}
                data-testid={'workflow-connect-' + n.id}
                onClick={(ev) => {
                  ev.stopPropagation()
                  toggleConnect(n.id)
                }}
              />
              <span className="absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-border bg-muted" />
            </div>
          ))}

          {nodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              {schema ? t('workflowStudio.empty') : t('workflowStudio.needSchema')}
            </div>
          )}
        </div>

        {/* 属性面板 */}
        <Card className="w-72 flex-shrink-0">
          <CardContent className="flex flex-col gap-3 p-4 text-sm">
            <div className="font-medium">{t('workflowStudio.properties')}</div>
            {selectedNode && selectedSpec ? (
              <>
                <div>
                  <Label className="text-[11px] text-muted-foreground">
                    {t('workflowStudio.fieldId')}
                  </Label>
                  <div className="font-mono text-xs">{selectedNode.id}</div>
                </div>
                {selectedSpec.params.map((p) => {
                  // 打字中途的半截 JSON 是常态 ⇒ 输入框不报错，但**这一格原话
                  // 挂到字段下面**，存之前同一句话拦下（「能编辑」≠「能存」）。
                  const err = paramError(p, selectedNode.params[p.name])
                  return (
                  <div key={p.name} className="flex flex-col gap-1">
                    <Label className="text-[11px] text-muted-foreground">
                      {p.name}
                      {p.required ? ' *' : ''}
                    </Label>
                    {p.ty === 'enum' ? (
                      <NativeSelect
                        className="h-7 rounded-md border border-border bg-transparent px-2 text-xs"
                        value={String(selectedNode.params[p.name] ?? '')}
                        onChange={(e) => updateParam(selectedNode.id, p.name, e.target.value)}
                        data-testid={'workflow-param-' + p.name}
                      >
                        {(p.values ?? []).map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </NativeSelect>
                    ) : p.ty === 'bool' ? (
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.params[p.name])}
                        onChange={(e) => updateParam(selectedNode.id, p.name, e.target.checked)}
                        data-testid={'workflow-param-' + p.name}
                      />
                    ) : p.ty === 'json' || p.ty === 'list' ? (
                      <textarea
                        className="min-h-16 rounded-md border border-border bg-transparent px-2 py-1 font-mono text-[11px]"
                        value={asText(selectedNode.params[p.name])}
                        onChange={(e) =>
                          updateParam(selectedNode.id, p.name, fromText(p.ty, e.target.value))
                        }
                        data-testid={'workflow-param-' + p.name}
                      />
                    ) : (
                      <Input
                        type={p.ty === 'number' ? 'number' : 'text'}
                        value={asText(selectedNode.params[p.name])}
                        onChange={(e) =>
                          updateParam(selectedNode.id, p.name, fromText(p.ty, e.target.value))
                        }
                        className="h-7 text-xs"
                        data-testid={'workflow-param-' + p.name}
                      />
                    )}
                    {err && (
                      <p
                        className="text-[10px] text-destructive"
                        data-testid={'workflow-param-error-' + p.name}
                      >
                        {err}
                      </p>
                    )}
                  </div>
                  )
                })}
                {/* ⚠️ **分支绑定这一格**（2026-11-29 这一刀）：服务端判「condition
                    声明的每一个分支必须有一条出边绑定它」⇒ ⇒ 画布必须给一处**能改**
                    的地方（以前没有 ⇒ ⇒ 结构性画不出合法图，存一次撞一次 422）。
                    ⚠️ 提示用**原话**照 paramError/ArtifactImageTile 的先例（词表键版欠着）。 */}
                {selectedNode.kind === 'condition' &&
                  (() => {
                    const labels = branchLabelsOf(selectedNode)
                    const unbound = unboundBranchErrors([selectedNode], edges)
                    return (
                      <div className="mt-2 border-t border-border pt-2">
                            <div className="text-[11px] text-muted-foreground">
                              {t('workflowStudio.branchBinding')}
                            </div>
                        {edges
                          .filter((e) => e.from === selectedNode.id)
                          .map((e) => (
                            <div key={e.from + '->' + e.to} className="mt-1 flex items-center gap-2">
                              <span className="font-mono text-[11px] text-muted-foreground">
                                → {e.to}
                              </span>
                              <NativeSelect
                                className="h-7 rounded-md border border-border bg-transparent px-2 text-xs"
                                value={e.branch ?? ''}
                                onChange={(ev) => updateEdgeBranch(e.from, e.to, ev.target.value)}
                                data-testid={`workflow-edge-branch-${e.from}-${e.to}`}
                              >
                                <option value="">{t('workflowStudio.branchCatchAll')}</option>
                                {labels.map((label) => (
                                  <option key={label} value={label}>
                                    {label}
                                  </option>
                                ))}
                              </NativeSelect>
                            </div>
                          ))}
                        {unbound.map((b) => (
                          <p
                            key={b.label}
                            className="mt-1 text-[10px] text-destructive"
                            data-testid={'workflow-branch-error-' + b.label}
                          >
                            {b.why}
                          </p>
                        ))}
                      </div>
                    )
                  })()}
                <div className="mt-2 border-t border-border pt-2">
                  <div className="text-[11px] text-muted-foreground">
                    {t('workflowStudio.policyTitle')}
                  </div>
                  {(schema?.node_params ?? []).map((p) => {
                    const err = paramError(p, selectedNode.policy[p.name])
                    return (
                    <div key={p.name} className="mt-1 flex flex-col gap-1">
                      <Label className="text-[11px] text-muted-foreground">{p.name}</Label>
                      <Input
                        type={p.ty === 'number' ? 'number' : 'text'}
                        value={asText(selectedNode.policy[p.name])}
                        onChange={(e) =>
                          updatePolicy(selectedNode.id, p.name, fromText(p.ty, e.target.value))
                        }
                        className="h-7 text-xs"
                        data-testid={'workflow-policy-' + p.name}
                      />
                      {err && (
                        <p
                          className="text-[10px] text-destructive"
                          data-testid={'workflow-policy-error-' + p.name}
                        >
                          {err}
                        </p>
                      )}
                    </div>
                    )
                  })}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-destructive"
                  onClick={() => removeNode(selectedNode.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('workflowStudio.deleteNode')}
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">{t('workflowStudio.noSelection')}</p>
            )}
            <div className="mt-2 flex items-center gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
              <ArrowRight className="h-3 w-3" />
              {t('workflowStudio.connectHint')}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
