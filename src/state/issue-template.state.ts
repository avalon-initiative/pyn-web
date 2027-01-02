import { composeIssueBody, initialValues } from '@avalon-initiative/pyn-common-ui'
import type {
  IssueFormField,
  IssueFormValues,
  IssueTemplate,
} from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'

type Wire = Schemas['IssueTemplate']
type WireField = Schemas['IssueFormField']

const FIELD_TYPES = ['markdown', 'input', 'textarea', 'dropdown', 'checkboxes'] as const
const fieldId = (f: WireField, i: number) => f.id ?? `field-${i}`

// A type the form cannot draw (`upload`) becomes an optional text area, so its answer can be typed.
function toField(f: WireField, i: number, unsupported: string): IssueFormField[] {
  const type = FIELD_TYPES.find((v) => v === f.type)
  const base = { id: fieldId(f, i), label: f.label ?? fieldId(f, i) }
  const description = f.description ?? undefined
  if (!type) {
    if (!f.label) return []
    const note = [description, unsupported].filter(Boolean).join('\n\n')
    return [{ ...base, type: 'textarea', description: note }]
  }
  const start = type === 'dropdown' && f.default != null ? f.options[f.default]?.label : f.value
  return [
    {
      ...base,
      type,
      description,
      placeholder: f.placeholder ?? undefined,
      value: start ?? undefined,
      options: f.options,
      required: f.required,
      multiple: f.multiple,
    },
  ]
}

export function toTemplate(t: Wire, unsupported: string): IssueTemplate {
  const fields = t.fields?.flatMap((f, i) => toField(f, i, unsupported))
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    title: t.title ?? undefined,
    type: t.type ?? undefined,
    labels: t.labels,
    assignees: t.assignees,
    body: t.body ?? undefined,
    fields: fields?.length ? fields : undefined,
  }
}

// The library does not quote a `render` field, so a form with one is composed again here.
export function issueBody(
  wire: Wire | null,
  template: IssueTemplate | null,
  values: IssueFormValues,
  composed: string,
): string {
  const quoted = (wire?.fields ?? []).flatMap((f, i) => {
    const text = values[fieldId(f, i)]
    if (!f.render || typeof text !== 'string' || !text.trim()) return []
    const runs = text.match(/`{3,}/g) ?? []
    const fence = '`'.repeat(Math.max(3, ...runs.map((r) => r.length + 1)))
    return [[fieldId(f, i), `${fence}${f.render}\n${text.trimEnd()}\n${fence}`]]
  })
  if (!quoted.length || !template?.fields) return composed
  return composeIssueBody(template.fields, { ...values, ...Object.fromEntries(quoted) })
}

/** Whether anything was typed beyond what the template fills in. */
export function draftTyped(
  template: IssueTemplate | null,
  title: string,
  body: string,
  values: IssueFormValues,
): boolean {
  const typed = (now: string, given?: string) => !!now.trim() && now !== (given ?? '')
  if (typed(title, template?.title) || typed(body, template?.body)) return true
  const start = initialValues(template?.fields ?? [])
  return Object.entries(start).some(
    ([id, value]) => id in values && JSON.stringify(values[id]) !== JSON.stringify(value),
  )
}
