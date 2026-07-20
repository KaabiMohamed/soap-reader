import { useMemo } from 'react'

/**
 * Read-only XML display with lightweight regex token highlighting.
 * (No external highlighter dependency.)
 */
export function XmlViewer({ xml }: { xml: string }): React.JSX.Element {
  const tokens = useMemo(() => tokenize(xml), [xml])
  return (
    <pre className="xml-viewer">
      {tokens.map((t, i) => (
        <span key={i} className={`xml-${t.kind}`}>
          {t.text}
        </span>
      ))}
    </pre>
  )
}

interface Token {
  kind: 'comment' | 'tag' | 'attr' | 'value' | 'text' | 'decl'
  text: string
}

const TOKEN_RE =
  /(<!--[\s\S]*?-->)|(<\?[\s\S]*?\?>)|(<\/?[\w.:-]+)|(\/?>)|([\w.:-]+=)("[^"]*")|([^<]+)/g

function tokenize(xml: string): Token[] {
  const tokens: Token[] = []
  let m: RegExpExecArray | null
  TOKEN_RE.lastIndex = 0
  while ((m = TOKEN_RE.exec(xml)) !== null) {
    if (m[1]) tokens.push({ kind: 'comment', text: m[1] })
    else if (m[2]) tokens.push({ kind: 'decl', text: m[2] })
    else if (m[3]) tokens.push({ kind: 'tag', text: m[3] })
    else if (m[4]) tokens.push({ kind: 'tag', text: m[4] })
    else if (m[5]) {
      tokens.push({ kind: 'attr', text: m[5] })
      tokens.push({ kind: 'value', text: m[6] })
    } else if (m[7]) tokens.push({ kind: 'text', text: m[7] })
  }
  return tokens
}
