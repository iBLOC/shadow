import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import {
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
} from "@/components/ui/questionnaire"

/**
 * 原生控件契约 —— 这一族的**读答案方式**全靠原生 input：
 *   · AgentClarificationDialog：`form.elements.namedItem(name)`
 *     ⇒ 期望 RadioNodeList（单选）/ CheckboxNodeList（多选）
 *   · BindModelDialog：`new FormData(form)` ⇒ `fd.get('provider')` / `fd.getAll('capabilities')`
 * ⇒ ⇒ 这一份把「原生 name/value ＋ radio/checkbox 判定 ＋ 多步引擎」钉死。
 */

interface HarnessProps {
  multiple?: boolean
  required?: boolean
  withInput?: boolean
  onSubmit?: (form: HTMLFormElement) => void
}

function Harness({ multiple = false, required = true, withInput = false, onSubmit }: HarnessProps) {
  return (
    <Questionnaire
      items={[
        { name: "first", required },
        { name: "second", required: false },
      ]}
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit?.(event.currentTarget)
      }}
    >
      <QuestionnaireProgress />

      <QuestionnaireItem name="first" required={required} multiple={multiple}>
        <QuestionnaireTitle>First question</QuestionnaireTitle>
        <QuestionnaireDescription>First description</QuestionnaireDescription>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="alpha" shortcut="A">
            Alpha
            <QuestionnaireChoiceDescription>Alpha description</QuestionnaireChoiceDescription>
          </QuestionnaireChoice>
          <QuestionnaireChoice value="beta">Beta</QuestionnaireChoice>
          {withInput ? (
            <QuestionnaireInput aria-label="Other" placeholder="Describe…" />
          ) : null}
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireItem name="second">
        <QuestionnaireTitle>Second question</QuestionnaireTitle>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="gamma">Gamma</QuestionnaireChoice>
        </QuestionnaireChoices>
      </QuestionnaireItem>

      <QuestionnaireActions>
        <QuestionnairePrevious>Previous</QuestionnairePrevious>
        <QuestionnaireSkip>Skip</QuestionnaireSkip>
        <QuestionnaireNext>Next</QuestionnaireNext>
        <QuestionnaireSubmit>Submit</QuestionnaireSubmit>
      </QuestionnaireActions>
    </Questionnaire>
  )
}

function firstForm(container: HTMLElement): HTMLFormElement {
  const form = container.querySelector("form")
  if (!form) throw new Error("questionnaire must render a real <form>")
  return form as HTMLFormElement
}

describe("questionnaire —— 原生控件契约", () => {
  it("渲染真 <form>，且默认是 radio（multiple 缺省 false）", () => {
    const { container } = render(<Harness />)
    const form = firstForm(container)

    const inputs = Array.from(
      form.querySelectorAll<HTMLInputElement>('input[name="first"]'),
    )
    expect(inputs).toHaveLength(2)
    expect(inputs.every((input) => input.type === "radio")).toBe(true)
    expect(inputs.map((input) => input.value)).toEqual(["alpha", "beta"])

    // AgentClarificationDialog 的读法：单选 ⇒ RadioNodeList
    const nodeList = form.elements.namedItem("first")
    expect(nodeList).toBeInstanceOf(RadioNodeList)
  })

  it("multiple ⇒ checkbox，且 name 共用、value 各不相同", () => {
    const { container } = render(<Harness multiple />)
    const form = firstForm(container)

    const inputs = Array.from(
      form.querySelectorAll<HTMLInputElement>('input[name="first"]'),
    )
    expect(inputs).toHaveLength(2)
    expect(inputs.every((input) => input.type === "checkbox")).toBe(true)

    fireEvent.click(inputs[0])
    fireEvent.click(inputs[1])

    // BindModelDialog 的读法：多选 ⇒ FormData.getAll 拿得到多个
    const fd = new FormData(form)
    expect(fd.getAll("first")).toEqual(["alpha", "beta"])
  })

  it("单选时 RadioNodeList.value 就是被选中的那一枚", () => {
    const { container } = render(<Harness />)
    const form = firstForm(container)

    const beta = form.querySelector<HTMLInputElement>('input[name="first"][value="beta"]')
    expect(beta).not.toBeNull()
    fireEvent.click(beta as HTMLInputElement)

    const nodeList = form.elements.namedItem("first")
    expect((nodeList as RadioNodeList).value).toBe("beta")
  })

  it("必答题没答 ⇒ 不许往下走，并亮出错误", () => {
    const { container } = render(<Harness required />)

    expect(screen.getByText("Question 1 of 2")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Next" }))

    // 仍停在第一题
    expect(screen.getByText("Question 1 of 2")).toBeTruthy()
    const error = container.querySelector('[data-slot="questionnaire-error"]')
    expect((error as HTMLElement).hidden).toBe(false)
  })

  it("答了 ⇒ 能往下走；最后一步能提交", () => {
    const onSubmit = vi.fn()
    const { container } = render(<Harness onSubmit={onSubmit} />)

    const alpha = container.querySelector<HTMLInputElement>('input[name="first"][value="alpha"]')
    fireEvent.click(alpha as HTMLInputElement)
    fireEvent.click(screen.getByRole("button", { name: "Next" }))

    expect(screen.getByText("Question 2 of 2")).toBeTruthy()

    const gamma = container.querySelector<HTMLInputElement>('input[name="second"][value="gamma"]')
    fireEvent.click(gamma as HTMLInputElement)
    fireEvent.click(screen.getByRole("button", { name: "Submit" }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it("非必答题**没答也没跳过** ⇒ 提交照样被挡（shadcn 同款规则）", () => {
    // 旧 primitive 的校验：放行只有三条 —— 禁用 / (已跳过且非必答) / 已作答。
    // ⇒ ⇒ 「非必答」**不等于**「可以空着提交」⇒ 必须答或跳过。
    const onSubmit = vi.fn()
    const { container } = render(<Harness onSubmit={onSubmit} />)

    const alpha = container.querySelector<HTMLInputElement>(
      'input[name="first"][value="alpha"]',
    )
    fireEvent.click(alpha as HTMLInputElement)
    fireEvent.click(screen.getByRole("button", { name: "Next" }))
    expect(screen.getByText("Question 2 of 2")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Submit" }))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("非必答题可以「跳过」", () => {
    const { container } = render(<Harness required={false} />)

    fireEvent.click(screen.getByRole("button", { name: "Skip" }))
    expect(screen.getByText("Question 2 of 2")).toBeTruthy()
  })

  it("自由输入框带原生 name（答过之后），且能被 FormData 读到", () => {
    const { container } = render(<Harness withInput />)
    const form = firstForm(container)

    const freeform = container.querySelector<HTMLInputElement>('[data-slot="questionnaire-input"]')
    expect(freeform).not.toBeNull()
    expect((freeform as HTMLInputElement).type).toBe("text")

    fireEvent.change(freeform as HTMLInputElement, { target: { value: "  " } })
    // 只打了空白 ⇒ 不算「答了」⇒ 原生 name 还没挂上
    expect((freeform as HTMLInputElement).name).toBe("")

    fireEvent.change(freeform as HTMLInputElement, { target: { value: "my own answer" } })
    expect((freeform as HTMLInputElement).name).toBe("first")
    expect(new FormData(form).get("first")).toBe("my own answer")
  })

  it("data-slot 清单一件不少（旧实现的 23 个取值全在）", () => {
    const { container } = render(<Harness withInput />)
    const slots = new Set(
      Array.from(container.querySelectorAll<HTMLElement>("[data-slot]")).map(
        (element) => element.getAttribute("data-slot") as string,
      ),
    )
    for (const slot of [
      "questionnaire",
      "questionnaire-progress",
      "questionnaire-item",
      "questionnaire-title",
      "questionnaire-description",
      "questionnaire-choices",
      "questionnaire-choice",
      "questionnaire-choice-input",
      "questionnaire-choice-indicator",
      "questionnaire-choice-indicator-dot",
      "questionnaire-choice-indicator-check",
      "questionnaire-choice-label",
      "questionnaire-choice-shortcut",
      "questionnaire-choice-description",
      "questionnaire-input-wrapper",
      "questionnaire-input",
      "questionnaire-error",
      "questionnaire-actions",
      "questionnaire-previous",
      "questionnaire-skip",
      "questionnaire-next",
      "questionnaire-submit",
    ]) {
      expect(slots.has(slot)).toBe(true)
    }
  })

  it("自由输入单独也能把必答题算作「答了」", () => {
    const { container } = render(<Harness withInput />)

    const freeform = container.querySelector<HTMLInputElement>('[data-slot="questionnaire-input"]')
    fireEvent.change(freeform as HTMLInputElement, { target: { value: "my own answer" } })

    fireEvent.click(screen.getByRole("button", { name: "Next" }))
    expect(screen.getByText("Question 2 of 2")).toBeTruthy()
  })
})
