"use client"

/**
 * 问卷（多步）—— **底座：astryx**（2026-12-20 那一刀：去掉桌面端最后一处 shadcn）
 *
 * ⚠️ **为什么重写而不是包一层** —— 旧版是 `@shadcn/react/questionnaire` 的薄壳
 * ⇒ ⇒ 那个 primitive 把「一题是多选还是单选」「没答能不能往下走」「跳过」这些
 * 规则全塞在**它自己的 context 里** ⇒ ⇒ 我们要保留这些规则就只能整体重写。
 *
 * ⚠️ **radio / checkbox 的判定规则（逐字复刻）** —— 旧 primitive 的判定**不在**
 * `Root.items` 上（`QuestionnaireItemDefinition` 只有 `choices/disabled/name/required`，
 * **没有** `type` 字段）⇒ ⇒ 真正的开关是 `<QuestionnaireItem multiple>`：
 *   · `multiple` 缺省 **false** ⇒ ⇒ **radio**（单选）
 *   · `multiple` 为 true ⇒ ⇒ **checkbox**（多选）
 *   （旧 primitive 源码：`let R = g ? "checkbox" : "radio"`，`g` ＝ item 的
 *    `multiple`。）
 * ⇒ ⇒ **两个调用点都没传 `multiple`** ⇒ ⇒ 今天的 `capabilities` 一栏**其实是
 * 单选**（radio）⇒ ⇒ `fd.getAll('capabilities')` 最多只拿到一个值
 * ⇒ ⇒ 这是**既存怪癖**，本刀**照抄不改**（见交付报告）。
 *
 * ⚠️ **为什么选择器不用 astryx 的 RadioList / CheckboxList** ——
 *   ① `CheckboxList` **没有** `htmlName`（读源码确认）⇒ ⇒ 它的原生 checkbox
 *      **拿不到 name** ⇒ ⇒ `fd.getAll('capabilities')` 直接读不到东西
 *      ⇒ ⇒ 硬性契约（原生 name/value）不成立。
 *   ② `RadioList` / `CheckboxList` 把 children 塞进 `role="radiogroup"` /
 *      `<ul>` ⇒ ⇒ 而**自由输入框是 `QuestionnaireChoices` 的子节点**
 *      ⇒ ⇒ 一个文本框落进 radiogroup / `<ul>` 是无效结构。
 *   ③ `RadioListItem` / `CheckboxListItem` **不暴露那枚原生 input**
 *      ⇒ ⇒ `data-slot="questionnaire-choice-input"` 挂不上去。
 * ⇒ ⇒ 选择器改用**原生 input ＋ 本仓 Tailwind 令牌**（与旧版逐字同构），
 *      其余槽位能上 astryx 的就上（Button / TextInput）。
 */

import * as React from "react"
import { TextInput, type TextInputType } from "@astryxdesign/core/TextInput"

import { cn } from "@/lib/utils"
import { Button, buttonVariants } from "@/components/ui/button"
import { IconPlaceholder } from "@/components/ui/icon-placeholder"

/* ============================================================
 * 类型
 * ============================================================ */

export type QuestionnaireItemStatus = "unanswered" | "answered" | "skipped"

export interface QuestionnaireChoiceDefinition {
  disabled?: boolean
  value: string
}

export interface QuestionnaireItemDefinition {
  choices?: readonly QuestionnaireChoiceDefinition[]
  disabled?: boolean
  name: string
  required?: boolean
}

/** 一道题在引擎里的运行态。 */
interface ItemRuntime {
  /** 已选中的选项值（radio 至多一个；checkbox 可多个） */
  selectedValues: string[]
  /** 自由输入框里有东西 */
  inputFilled: boolean
  /** 这道题登记过一个自由输入框 */
  hasInput: boolean
  /** 被「跳过」了 */
  skipped: boolean
  /** 用户点过「下一步」但没过校验 */
  triedInvalid: boolean
}

/** 一道题自身的属性（由 `QuestionnaireItem` 的 props 登记）。 */
interface ItemMeta {
  disabled: boolean
  required: boolean
  multiple: boolean
  invalidProp: boolean
  /** 登记顺序（DOM 顺序）—— 只有 `Root.items` 缺席时才用来定序 */
  seq: number
}

const EMPTY_RUNTIME: ItemRuntime = {
  selectedValues: [],
  inputFilled: false,
  hasInput: false,
  skipped: false,
  triedInvalid: false,
}

/* ============================================================
 * Context
 * ============================================================ */

interface QuestionnaireRootContextValue {
  /** 当前题序号（1 起） */
  current: number
  first: boolean
  last: boolean
  total: number
  currentItemName: string | null
  /** 有序的题目名（`Root.items` 优先，否则按登记顺序） */
  itemOrder: string[]
  /** 当前题是否必答（决定「跳过」按钮出不出现） */
  activeItemRequired: boolean
  /** 当前题状态 */
  activeItemStatus: QuestionnaireItemStatus
  goNext: () => void
  goPrevious: () => void
  skipCurrent: () => void
  /** 题目登记（题面属性）—— 返回注销函数 */
  registerItem: (name: string, meta: Omit<ItemMeta, "seq">) => () => void
  getRuntime: (name: string) => ItemRuntime
  updateRuntime: (name: string, patch: Partial<ItemRuntime>) => void
  /** 这道题能不能往下走 */
  canAdvance: (name: string) => boolean
  /** 这道题该不该显示错误 */
  isInvalid: (name: string) => boolean
  /** 登记题目 DOM（用于切步后聚焦） */
  registerItemRef: (name: string, element: HTMLElement | null) => void
}

interface QuestionnaireItemContextValue {
  name: string
  multiple: boolean
  required: boolean
  disabled: boolean
  status: QuestionnaireItemStatus
  invalid: boolean
  selectedValues: string[]
  /** 自由输入框是不是「当前选中」的那个控件（单选时与 radio 互斥） */
  inputSelected: boolean
  hasInput: boolean
  toggleValue: (value: string, checked: boolean) => void
  setInputFilled: (filled: boolean) => void
  registerInput: () => void
}

const QuestionnaireRootContext = React.createContext<QuestionnaireRootContextValue | null>(null)
const QuestionnaireItemContext = React.createContext<QuestionnaireItemContextValue | null>(null)

function useQuestionnaireRoot(component: string): QuestionnaireRootContextValue {
  const ctx = React.useContext(QuestionnaireRootContext)
  if (!ctx) {
    throw new Error(`<${component}> 必须在 <Questionnaire> 内部使用`)
  }
  return ctx
}

function useQuestionnaireItem(component: string): QuestionnaireItemContextValue {
  const ctx = React.useContext(QuestionnaireItemContext)
  if (!ctx) {
    throw new Error(`<${component}> 必须在 <QuestionnaireItem> 内部使用`)
  }
  return ctx
}

/* ============================================================
 * 工具
 * ============================================================ */

function statusOf(runtime: ItemRuntime): QuestionnaireItemStatus {
  if (runtime.skipped) return "skipped"
  if (runtime.selectedValues.length > 0 || runtime.inputFilled) return "answered"
  return "unanswered"
}

/** 旧 primitive 的初值规则：`defaultItem` 命中且未禁用 ⇒ 用它；否则第一个启用的题。 */
function initialItemName(
  items: readonly QuestionnaireItemDefinition[] | undefined,
  defaultItem: string | undefined,
): string | null {
  if (!items) return null
  const enabled = items.filter((entry) => !entry.disabled)
  if (defaultItem) {
    const found = enabled.find((entry) => entry.name === defaultItem)
    if (found) return found.name
  }
  return enabled[0]?.name ?? null
}

/* ============================================================
 * Questionnaire（根）—— 真 `<form>`
 * ============================================================ */

export interface QuestionnaireProps
  extends Omit<React.ComponentPropsWithRef<"form">, "defaultValue" | "value"> {
  /** 起始题（`Root.items` 里的一项） */
  defaultItem?: string
  /** 受控的当前题 */
  item?: string
  /** 题目清单 —— 决定**步序**与**总步数** */
  items?: readonly QuestionnaireItemDefinition[]
  /** 当前题变化时回调 */
  onItemChange?: (item: string) => void
}

function Questionnaire({
  className,
  children,
  defaultItem,
  item: controlledItem,
  items,
  onItemChange,
  onReset,
  onSubmit,
  noValidate = true,
  ...props
}: QuestionnaireProps) {
  const formRef = React.useRef<HTMLFormElement | null>(null)
  const [currentItemName, setCurrentItemName] = React.useState<string | null>(() =>
    initialItemName(items, defaultItem),
  )
  const [runtime, setRuntime] = React.useState<Record<string, ItemRuntime>>({})
  const [meta, setMeta] = React.useState<Record<string, ItemMeta>>({})

  const seqRef = React.useRef<Map<string, number>>(new Map())
  const seqCounterRef = React.useRef(0)
  const itemRefs = React.useRef<Map<string, HTMLElement>>(new Map())
  const shouldFocusRef = React.useRef(false)

  /** 受控优先 */
  const activeItemName = controlledItem ?? currentItemName

  /**
   * 步序 —— `Root.items` 说了算（这就是旧 primitive 的 `M = d?.enabledItems ?? N`）：
   * 给了 `items` 就**只**按它定序与定数；没给才按 DOM 登记顺序。
   */
  const itemOrder = React.useMemo(() => {
    if (items) {
      return items.filter((entry) => !entry.disabled).map((entry) => entry.name)
    }
    return Object.entries(meta)
      .sort((a, b) => a[1].seq - b[1].seq)
      .filter(([, entry]) => !entry.disabled)
      .map(([name]) => name)
  }, [items, meta])

  const total = itemOrder.length
  const currentIndex = activeItemName ? itemOrder.indexOf(activeItemName) : -1
  const current = currentIndex < 0 ? 0 : currentIndex + 1
  const first = total > 0 && currentIndex === 0
  const last = total > 0 && currentIndex === total - 1

  const getRuntime = React.useCallback(
    (name: string): ItemRuntime => runtime[name] ?? EMPTY_RUNTIME,
    [runtime],
  )

  const updateRuntime = React.useCallback((name: string, patch: Partial<ItemRuntime>) => {
    setRuntime((prev) => ({
      ...prev,
      [name]: { ...(prev[name] ?? EMPTY_RUNTIME), ...patch },
    }))
  }, [])

  /** 稳定身份 —— Item 的登记 effect 依赖它，不能每帧换。 */
  const registerItem = React.useCallback(
    (name: string, itemMeta: Omit<ItemMeta, "seq">) => {
      if (!seqRef.current.has(name)) {
        seqRef.current.set(name, seqCounterRef.current++)
      }
      const seq = seqRef.current.get(name) as number
      setMeta((prev) => ({ ...prev, [name]: { ...itemMeta, seq } }))
      return () => {
        setMeta((prev) => {
          if (!(name in prev)) return prev
          const next = { ...prev }
          delete next[name]
          return next
        })
      }
    },
    [],
  )

  const registerItemRef = React.useCallback((name: string, element: HTMLElement | null) => {
    if (element) {
      itemRefs.current.set(name, element)
    } else {
      itemRefs.current.delete(name)
    }
  }, [])

  /**
   * 校验规则（逐字复刻旧 primitive 的 `validate`）：
   *   · 禁用 ⇒ 放行
   *   · 已跳过且非必答 ⇒ 放行
   *   · 已作答 ⇒ 放行
   *   · 其余（未答、也没跳过）⇒ **挡住**
   */
  const canAdvance = React.useCallback(
    (name: string): boolean => {
      const itemMeta = meta[name]
      if (!itemMeta) return true
      if (itemMeta.disabled) return true
      const currentRuntime = runtime[name] ?? EMPTY_RUNTIME
      if (currentRuntime.skipped && !itemMeta.required) return true
      return !itemMeta.invalidProp && statusOf(currentRuntime) === "answered"
    },
    [meta, runtime],
  )

  const isInvalid = React.useCallback(
    (name: string): boolean => {
      const itemMeta = meta[name]
      if (!itemMeta) return false
      if (itemMeta.disabled) return false
      const currentRuntime = runtime[name] ?? EMPTY_RUNTIME
      if (currentRuntime.skipped && !itemMeta.required) return false
      if (itemMeta.invalidProp) return true
      return currentRuntime.triedInvalid && !canAdvance(name)
    },
    [canAdvance, meta, runtime],
  )

  const goTo = React.useCallback(
    (name: string) => {
      shouldFocusRef.current = true
      setCurrentItemName(name)
      onItemChange?.(name)
    },
    [onItemChange],
  )

  const goNext = React.useCallback(() => {
    if (!activeItemName) return
    if (!canAdvance(activeItemName)) {
      updateRuntime(activeItemName, { triedInvalid: true })
      return
    }
    const index = itemOrder.indexOf(activeItemName)
    if (index < 0 || index >= itemOrder.length - 1) return
    goTo(itemOrder[index + 1])
  }, [activeItemName, canAdvance, goTo, itemOrder, updateRuntime])

  const goPrevious = React.useCallback(() => {
    if (!activeItemName) return
    const index = itemOrder.indexOf(activeItemName)
    if (index <= 0) return
    goTo(itemOrder[index - 1])
  }, [activeItemName, goTo, itemOrder])

  const skipCurrent = React.useCallback(() => {
    if (!activeItemName) return
    const itemMeta = meta[activeItemName]
    if (itemMeta?.required) return
    updateRuntime(activeItemName, {
      selectedValues: [],
      inputFilled: false,
      skipped: true,
    })
    const index = itemOrder.indexOf(activeItemName)
    if (index >= 0 && index < itemOrder.length - 1) {
      goTo(itemOrder[index + 1])
      return
    }
    // 最后一题 ⇒ 直接提交
    formRef.current?.requestSubmit()
  }, [activeItemName, goTo, itemOrder, meta, updateRuntime])

  const handleSubmit = React.useCallback(
    (event: React.SubmitEvent<HTMLFormElement>) => {
      // 先按步序逐题校验：第一道过不去的题 ⇒ 跳过去并报错，不提交。
      for (const name of itemOrder) {
        if (canAdvance(name)) continue
        updateRuntime(name, { triedInvalid: true })
        event.preventDefault()
        goTo(name)
        return
      }
      onSubmit?.(event)
    },
    [canAdvance, goTo, itemOrder, onSubmit, updateRuntime],
  )

  const handleReset = React.useCallback(
    (event: React.SyntheticEvent<HTMLFormElement>) => {
      setRuntime({})
      const firstName = itemOrder[0] ?? null
      shouldFocusRef.current = false
      setCurrentItemName(firstName)
      if (firstName) onItemChange?.(firstName)
      onReset?.(event)
    },
    [itemOrder, onItemChange, onReset],
  )

  // 切步后把焦点交给新题（旧 primitive 的 `R?.focus()`）。
  React.useEffect(() => {
    if (!shouldFocusRef.current) return
    shouldFocusRef.current = false
    if (!activeItemName) return
    itemRefs.current.get(activeItemName)?.focus()
  }, [activeItemName])

  // 当前题不在清单里了（items 变了）⇒ 回到第一步。
  React.useEffect(() => {
    if (!activeItemName) return
    if (itemOrder.length === 0) return
    if (itemOrder.includes(activeItemName)) return
    goTo(itemOrder[0])
  }, [activeItemName, goTo, itemOrder])

  const activeItemStatus = activeItemName
    ? statusOf(runtime[activeItemName] ?? EMPTY_RUNTIME)
    : "unanswered"

  const activeItemRequired = React.useMemo(() => {
    const definition =
      activeItemName && items ? items.find((entry) => entry.name === activeItemName) : undefined
    if (definition) return !!definition.required
    return meta[activeItemName ?? ""]?.required ?? false
  }, [activeItemName, items, meta])

  const rootValue = React.useMemo<QuestionnaireRootContextValue>(
    () => ({
      current,
      first,
      last,
      total,
      currentItemName: activeItemName,
      itemOrder,
      activeItemRequired,
      activeItemStatus,
      goNext,
      goPrevious,
      skipCurrent,
      registerItem,
      getRuntime,
      updateRuntime,
      canAdvance,
      isInvalid,
      registerItemRef,
    }),
    [
      activeItemName,
      activeItemRequired,
      activeItemStatus,
      canAdvance,
      current,
      first,
      getRuntime,
      goNext,
      goPrevious,
      isInvalid,
      itemOrder,
      last,
      registerItem,
      registerItemRef,
      skipCurrent,
      total,
      updateRuntime,
    ],
  )

  return (
    <QuestionnaireRootContext.Provider value={rootValue}>
      <form
        ref={formRef}
        data-slot="questionnaire"
        noValidate={noValidate}
        onSubmit={handleSubmit}
        onReset={handleReset}
        className={cn("cn-questionnaire flex w-full min-w-0 flex-col", className)}
        {...props}
      >
        {children}
      </form>
    </QuestionnaireRootContext.Provider>
  )
}

/* ============================================================
 * QuestionnaireProgress —— 进度读数（纯文本，不换成 astryx Stepper）
 * ============================================================ */

function QuestionnaireProgress({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const root = useQuestionnaireRoot("Questionnaire.Progress")
  const text = root.total > 0 ? `Question ${root.current} of ${root.total}` : undefined
  return (
    <div
      data-slot="questionnaire-progress"
      role="progressbar"
      aria-label="Questionnaire progress"
      aria-live="polite"
      aria-valuemin={root.total ? 1 : undefined}
      aria-valuemax={root.total || undefined}
      aria-valuenow={root.total ? root.current : undefined}
      aria-valuetext={text}
      data-current={root.current}
      data-first={root.first ? "" : undefined}
      data-last={root.last ? "" : undefined}
      data-total={root.total}
      className={cn(
        "cn-questionnaire-progress min-h-[1lh] w-fit min-w-[14ch] font-medium text-muted-foreground tabular-nums",
        className
      )}
      {...props}
    >
      {children ?? text}
    </div>
  )
}

/* ============================================================
 * QuestionnaireItem —— 一道题（`<fieldset>`）
 * ============================================================ */

export interface QuestionnaireItemProps
  extends Omit<React.ComponentPropsWithRef<"fieldset">, "name" | "value"> {
  /** 题目名 —— 同时是**原生 name**（radio 组 / checkbox 组共用） */
  name: string
  /** 是否多选 —— **true ⇒ checkbox；缺省 false ⇒ radio** */
  multiple?: boolean
  required?: boolean
  disabled?: boolean
  invalid?: boolean
}

function QuestionnaireItem({
  className,
  children,
  disabled = false,
  invalid = false,
  multiple = false,
  name,
  required = false,
  ...props
}: QuestionnaireItemProps) {
  const root = useQuestionnaireRoot("Questionnaire.Item")
  const { registerItem } = root
  const current = root.getRuntime(name)
  const status = statusOf(current)
  const active = !disabled && root.currentItemName === name
  const invalidNow = root.isInvalid(name)

  React.useEffect(
    () => registerItem(name, { disabled, required, multiple, invalidProp: invalid }),
    [registerItem, name, disabled, required, multiple, invalid]
  )

  const toggleValue = React.useCallback(
    (value: string, checked: boolean) => {
      const currentRuntime = root.getRuntime(name)
      const selectedValues = multiple
        ? checked
          ? currentRuntime.selectedValues.includes(value)
            ? currentRuntime.selectedValues
            : [...currentRuntime.selectedValues, value]
          : currentRuntime.selectedValues.filter((entry) => entry !== value)
        : checked
          ? [value]
          : []
      root.updateRuntime(name, {
        selectedValues,
        // 单选题里 radio 与自由输入**互斥**（旧 primitive 的 selectedAnswerIds 语义）
        inputFilled: multiple
          ? currentRuntime.inputFilled
          : checked
            ? false
            : currentRuntime.inputFilled,
        skipped: false,
      })
    },
    [multiple, name, root],
  )

  const setInputFilled = React.useCallback(
    (filled: boolean) => {
      const currentRuntime = root.getRuntime(name)
      root.updateRuntime(name, {
        inputFilled: filled,
        // 单选题里自由输入与 radio 互斥
        selectedValues: multiple
          ? currentRuntime.selectedValues
          : filled
            ? []
            : currentRuntime.selectedValues,
        skipped: false,
      })
    },
    [multiple, name, root],
  )

  const registerInput = React.useCallback(() => {
    root.updateRuntime(name, { hasInput: true })
  }, [name, root])

  const itemValue = React.useMemo<QuestionnaireItemContextValue>(
    () => ({
      name,
      multiple,
      required,
      disabled,
      status,
      invalid: invalidNow,
      selectedValues: current.selectedValues,
      inputSelected: current.inputFilled,
      hasInput: current.hasInput,
      toggleValue,
      setInputFilled,
      registerInput,
    }),
    [
      current.hasInput,
      current.inputFilled,
      current.selectedValues,
      disabled,
      invalidNow,
      multiple,
      name,
      registerInput,
      required,
      setInputFilled,
      status,
      toggleValue,
    ],
  )

  return (
    <QuestionnaireItemContext.Provider value={itemValue}>
      <fieldset
        data-slot="questionnaire-item"
        data-active={active ? "" : undefined}
        data-disabled={disabled ? "" : undefined}
        data-invalid={invalidNow ? "" : undefined}
        data-multiple={multiple ? "" : undefined}
        data-required={required ? "" : undefined}
        data-status={status}
        aria-invalid={invalidNow || undefined}
        disabled={disabled}
        hidden={!active}
        inert={!active}
        tabIndex={-1}
        ref={(element) => root.registerItemRef(name, element)}
        className={cn("cn-questionnaire-item min-w-0 border-0 p-0 outline-none", className)}
        {...props}
      >
        {children}
      </fieldset>
    </QuestionnaireItemContext.Provider>
  )
}

/* ============================================================
 * 题面
 * ============================================================ */

function QuestionnaireTitle({ className, ...props }: React.ComponentProps<"legend">) {
  return (
    <legend
      data-slot="questionnaire-title"
      className={cn("cn-questionnaire-title cn-font-heading text-pretty", className)}
      {...props}
    />
  )
}

function QuestionnaireDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="questionnaire-description"
      className={cn("cn-questionnaire-description text-pretty text-muted-foreground", className)}
      {...props}
    />
  )
}

function QuestionnaireChoices({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="questionnaire-choices"
      className={cn(
        "cn-questionnaire-choices group/questionnaire-choices grid min-w-0",
        className,
      )}
      {...props}
    />
  )
}

/* ============================================================
 * QuestionnaireChoice —— 一个选项（**原生 input**）
 * ============================================================ */

export interface QuestionnaireChoiceProps
  extends Omit<React.ComponentProps<"label">, "value"> {
  /** 选项值 —— 同时是原生 `value` */
  value: string
  /** 快捷键提示（如 "A"） */
  shortcut?: string
  disabled?: boolean
}

function QuestionnaireChoice({
  children,
  className,
  disabled = false,
  shortcut,
  value,
  ...props
}: QuestionnaireChoiceProps) {
  const item = useQuestionnaireItem("Questionnaire.Choice")
  const type = item.multiple ? "checkbox" : "radio"
  const checked = item.selectedValues.includes(value)
  const isDisabled = disabled || item.disabled

  return (
    <label
      data-slot="questionnaire-choice"
      data-type={type}
      data-checked={checked ? "" : undefined}
      data-unchecked={checked ? undefined : ""}
      data-disabled={isDisabled ? "" : undefined}
      data-invalid={item.invalid ? "" : undefined}
      data-shortcut={shortcut ? shortcut : undefined}
      className={cn(
        "cn-questionnaire-choice group/questionnaire-choice relative flex min-h-11 cursor-pointer items-start text-start transition-colors outline-none select-none",
        "data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <input
        data-slot="questionnaire-choice-input"
        type={type}
        name={item.name}
        value={value}
        checked={checked}
        disabled={isDisabled}
        // 必答的 radio 挂原生 required（旧 primitive 同款）；但表单带 noValidate，
        // 所以它不会替我们拦提交（拦不拦由引擎说了算）。
        required={item.required && !item.multiple && !item.hasInput}
        onChange={(event) => item.toggleValue(value, event.target.checked)}
        className="cn-questionnaire-choice-input absolute inset-0 z-10 size-full cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        data-slot="questionnaire-choice-indicator"
        className="cn-questionnaire-choice-indicator pointer-events-none relative flex shrink-0 items-center justify-center border group-data-[type=radio]/questionnaire-choice:rounded-full"
      >
        <span
          data-slot="questionnaire-choice-indicator-dot"
          className="cn-questionnaire-choice-indicator-dot hidden rounded-full group-data-[type=checkbox]/questionnaire-choice:hidden group-data-checked/questionnaire-choice:block"
        />
        <IconPlaceholder
          data-slot="questionnaire-choice-indicator-check"
          className="cn-questionnaire-choice-indicator-check hidden group-data-[type=radio]/questionnaire-choice:hidden group-data-checked/questionnaire-choice:block"
          lucide="CheckIcon"
          tabler="IconCheck"
          hugeicons="Tick02Icon"
          phosphor="CheckIcon"
          remixicon="RiCheckLine"
        />
      </span>
      <span
        data-slot="questionnaire-choice-label"
        className="cn-questionnaire-choice-label cn-questionnaire-choice-content flex min-w-0 flex-1 flex-col leading-snug"
      >
        {children}
      </span>
      <span
        data-slot="questionnaire-choice-shortcut"
        aria-hidden="true"
        hidden={!shortcut}
        className="cn-questionnaire-choice-shortcut cn-questionnaire-shortcut pointer-events-none ms-auto hidden shrink-0 group-data-[shortcut]/questionnaire-choice:inline-flex"
      >
        {shortcut}
      </span>
    </label>
  )
}

function QuestionnaireChoiceDescription({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="questionnaire-choice-description"
      className={cn("cn-questionnaire-choice-description", className)}
      {...props}
    />
  )
}

/* ============================================================
 * QuestionnaireInput —— 自由输入（astryx TextInput）
 * ============================================================ */

export interface QuestionnaireInputProps
  extends Omit<
    React.ComponentProps<"input">,
    | "onChange"
    | "type"
    | "value"
    | "defaultValue"
    | "defaultChecked"
    | "size"
    // astryx TextInput 自己拥有这几个（更窄的类型），不由原生 input 的宽类型进
    | "autoCapitalize"
    | "autoCorrect"
    | "enterKeyHint"
    | "inputMode"
    | "spellCheck"
  > {
  type?: React.ComponentProps<"input">["type"]
  value?: string
  defaultValue?: string
  onChange?: React.ChangeEventHandler<HTMLInputElement>
}

function QuestionnaireInput({
  className,
  defaultValue,
  onChange,
  placeholder,
  type = "text",
  value,
  ...props
}: QuestionnaireInputProps) {
  const item = useQuestionnaireItem("Questionnaire.Input")
  const [inner, setInner] = React.useState(defaultValue ?? "")
  const current = value ?? inner
  const ariaLabel = props["aria-label"]

  React.useEffect(() => {
    item.registerInput()
    // 只登记一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      data-slot="questionnaire-input-wrapper"
      className="cn-questionnaire-input-wrapper group/questionnaire-input relative min-w-0"
    >
      <TextInput
        data-slot="questionnaire-input"
        label={typeof ariaLabel === "string" ? ariaLabel : ""}
        isLabelHidden
        value={current}
        placeholder={placeholder}
        type={type as TextInputType}
        // 自由输入只有在「它就是当前选中项」时才带 name（旧 primitive 同款）
        htmlName={item.inputSelected ? item.name : undefined}
        onChange={(next, event) => {
          setInner(next)
          item.setInputFilled(next.trim().length > 0)
          onChange?.(event)
        }}
        controlClassName={cn(
          "cn-questionnaire-input min-h-11 w-full min-w-0 sm:min-h-0",
          className,
        )}
        {...props}
      />
    </div>
  )
}

/* ============================================================
 * QuestionnaireError —— 校验错误
 * ============================================================ */

function QuestionnaireError({
  className,
  children,
  id,
  ...props
}: React.ComponentProps<"p">) {
  const item = useQuestionnaireItem("Questionnaire.Error")
  const message =
    children ??
    (item.required
      ? "Choose an answer to continue."
      : "Choose an answer or skip this question.")
  return (
    <p
      data-slot="questionnaire-error"
      id={id}
      hidden={!item.invalid}
      role={item.invalid ? "alert" : undefined}
      className={cn("cn-questionnaire-error text-destructive", className)}
      {...props}
    >
      {message}
    </p>
  )
}

/* ============================================================
 * 动作区（astryx Button）
 * ============================================================ */

function QuestionnaireActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="questionnaire-actions"
      className={cn(
        "cn-questionnaire-actions grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center",
        className,
      )}
      {...props}
    />
  )
}

type NavButtonProps = React.ComponentProps<typeof Button> & {
  children?: React.ReactNode
}

function QuestionnairePrevious({
  children,
  className,
  size = "default",
  variant = "outline",
  ...props
}: NavButtonProps) {
  const root = useQuestionnaireRoot("Questionnaire.Previous")
  const visible = root.total > 1 && !root.first
  return (
    <Button
      type="button"
      data-slot="questionnaire-previous"
      data-size={size}
      data-variant={variant}
      data-visible={visible ? "" : undefined}
      data-hidden={visible ? undefined : ""}
      hidden={!visible}
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      tabIndex={visible ? undefined : -1}
      className={cn(
        buttonVariants({ size, variant }),
        "cn-questionnaire-previous col-start-1 row-start-1 min-h-11 justify-self-start sm:min-h-0",
        className,
      )}
      onClick={() => root.goPrevious()}
      {...props}
    >
      {children ?? "Previous"}
    </Button>
  )
}

function QuestionnaireSkip({
  children,
  className,
  size = "default",
  variant = "outline",
  ...props
}: NavButtonProps) {
  const root = useQuestionnaireRoot("Questionnaire.Skip")
  // 只有**非必答**的题才给「跳过」（旧 primitive：`activeItemRequired === false`）
  const visible = !root.activeItemRequired
  return (
    <Button
      type="button"
      data-slot="questionnaire-skip"
      data-size={size}
      data-variant={variant}
      data-visible={visible ? "" : undefined}
      data-hidden={visible ? undefined : ""}
      hidden={!visible}
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      tabIndex={visible ? undefined : -1}
      className={cn(
        buttonVariants({ size, variant }),
        "cn-questionnaire-skip col-start-2 row-start-1 min-h-11 justify-self-end sm:min-h-0",
        className,
      )}
      onClick={() => root.skipCurrent()}
      {...props}
    >
      {children ?? "Skip"}
    </Button>
  )
}

function QuestionnaireNext({
  children,
  className,
  size = "default",
  variant = "default",
  ...props
}: NavButtonProps) {
  const root = useQuestionnaireRoot("Questionnaire.Next")
  const visible = root.total > 1 && !root.last
  return (
    <Button
      type="button"
      data-slot="questionnaire-next"
      data-size={size}
      data-variant={variant}
      data-visible={visible ? "" : undefined}
      data-hidden={visible ? undefined : ""}
      hidden={!visible}
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      tabIndex={visible ? undefined : -1}
      className={cn(
        buttonVariants({ size, variant }),
        "cn-questionnaire-next col-start-3 row-start-1 min-h-11 justify-self-end sm:min-h-0",
        className,
      )}
      onClick={() => root.goNext()}
      {...props}
    >
      {children ?? "Next"}
    </Button>
  )
}

function QuestionnaireSubmit({
  children,
  className,
  size = "default",
  variant = "default",
  ...props
}: NavButtonProps) {
  const root = useQuestionnaireRoot("Questionnaire.Submit")
  const visible = root.total > 0 && root.last
  return (
    <Button
      type="submit"
      data-slot="questionnaire-submit"
      data-size={size}
      data-variant={variant}
      data-visible={visible ? "" : undefined}
      data-hidden={visible ? undefined : ""}
      hidden={!visible}
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      tabIndex={visible ? undefined : -1}
      className={cn(
        buttonVariants({ size, variant }),
        "cn-questionnaire-submit col-start-3 row-start-1 min-h-11 justify-self-end sm:min-h-0",
        className,
      )}
      {...props}
    >
      {children ?? "Submit"}
    </Button>
  )
}

export {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
}
