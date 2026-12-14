// The rule that keeps text out of templates and prop defaults: `pyn-texts/no-raw-text`.
// A component not moved to src/locales/en/<name>.json yet carries `/* eslint-disable pyn-texts/no-raw-text */` at the top of its script.

const TEXT_WORDS = new Set([
  'label',
  'title',
  'placeholder',
  'alt',
  'description',
  'heading',
  'help',
  'hint',
  'text',
  'caption',
  'message',
  'tooltip',
  'summary',
  'legend',
  'valuetext',
  'roledescription',
])

/** An attribute or prop whose name ends in a word for text: `label`, `confirm-label`, `emptyTitle`, `aria-valuetext`. */
export function isTextName(name) {
  const last = name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .split(/[-_]/)
    .pop()
    .toLowerCase()
  return TEXT_WORDS.has(last)
}

/** Text a person reads: not a symbol, a number or the name PYN. */
export function isText(value) {
  return typeof value === 'string' && /\p{L}/u.test(value) && value.trim() !== 'PYN'
}

const keyName = (property) =>
  property.key.type === 'Identifier' ? property.key.name : String(property.key.value)

function rule(context) {
  const report = (node, text) =>
    context.report({
      node,
      message: `raw text '${text.trim()}': put it in src/locales/en/<name>.json`,
    })

  function literals(node) {
    if (!node) return
    switch (node.type) {
      case 'Literal':
        if (isText(node.value)) report(node, node.value)
        break
      case 'TemplateLiteral':
        for (const q of node.quasis) if (isText(q.value.cooked)) report(q, q.value.cooked)
        node.expressions.forEach(literals)
        break
      case 'ConditionalExpression':
        literals(node.consequent)
        literals(node.alternate)
        break
      case 'LogicalExpression':
        literals(node.left)
        literals(node.right)
        break
      case 'BinaryExpression':
        if (node.operator === '+') {
          literals(node.left)
          literals(node.right)
        }
        break
      case 'TSAsExpression':
      case 'TSNonNullExpression':
        literals(node.expression)
        break
    }
  }

  function defaults(node, named) {
    if (!node) return
    if (node.type === 'ArrowFunctionExpression' && node.body.type !== 'BlockStatement') {
      defaults(node.body, named)
    } else if (node.type === 'ObjectExpression') {
      for (const p of node.properties) {
        if (p.type === 'Property') defaults(p.value, named || isTextName(keyName(p)))
      }
    } else if (named) {
      literals(node)
    }
  }

  const propDefaults = (props) => {
    for (const p of props.properties) {
      if (p.type !== 'Property' || p.value.type !== 'ObjectExpression') continue
      for (const q of p.value.properties) {
        if (q.type === 'Property' && keyName(q) === 'default')
          defaults(q.value, isTextName(keyName(p)))
      }
    }
  }

  const script = {
    CallExpression(node) {
      const name = node.callee.name
      if (name === 'withDefaults' && node.arguments[1]?.type === 'ObjectExpression')
        defaults(node.arguments[1], false)
      if (name === 'defineProps' && node.arguments[0]?.type === 'ObjectExpression')
        propDefaults(node.arguments[0])
    },
  }

  const template = {
    VText(node) {
      if (isText(node.value)) report(node, node.value)
    },
    VExpressionContainer(node) {
      if (node.parent?.type === 'VElement') literals(node.expression)
    },
    VAttribute(node) {
      if (!node.directive) {
        if (isTextName(node.key.rawName) && node.value && isText(node.value.value))
          report(node.value, node.value.value)
        return
      }
      const { name, argument } = node.key
      if (name.name === 'text') literals(node.value?.expression)
      else if (
        name.name === 'bind' &&
        argument?.type === 'VIdentifier' &&
        isTextName(argument.rawName)
      )
        literals(node.value?.expression)
    },
  }

  const services = context.sourceCode.parserServices
  return services.defineTemplateBodyVisitor
    ? services.defineTemplateBodyVisitor(template, script)
    : script
}

export const pynTexts = {
  rules: { 'no-raw-text': { meta: { type: 'problem', schema: [] }, create: rule } },
}

export const RAW_TEXT_RULE = 'pyn-texts/no-raw-text'
