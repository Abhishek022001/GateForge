import React, { useMemo } from 'react';
import katex from 'katex';
import { escapeHtml, isCurrencyPair } from '../utils/formatters';

interface MathTextProps {
  content: string;
  className?: string;
}

const PUA_MAP: Record<string, string> = {
  '\uF02B': '+',
  '\uF02D': '-',
  '\uF03D': '=',
  '\uF03E': '>',
  '\uF03C': '<',
  '\uF028': '(',
  '\uF029': ')',
  '\uF050': '\\Pi',
  '\uF071': '\\Theta',
  '\uF073': '\\sigma',
  '\uF057': '\\Omega',
  '\uF0AE': '\\rightarrow',
  '\uF0B4': '\\times',
  '\uF0CE': '\\in',
  '\uF0CD': '\\subseteq',
  '\uF0B9': '\\ne',
  '\uF0B3': '\\ge',
  '\uF0A3': '\\le',
  '\uF0C7': '\\cap',
  '\uF0C8': '\\cup',
  '\uF0B7': '•',
  '\uF0D7': '\\cdot',
  '\uF0B8': '/',
  '\uF066': '\\phi',
  '\uF0A2': "'",
  '\uF020': ' ',
};

export const LATEX_CMD_HINT =
  /\\(?:frac|sqrt|sum|int|prod|lim|log|ln|sin|cos|tan|Theta|Omega|alpha|beta|gamma|delta|lambda|mu|sigma|pi|infty|le|ge|ne|approx|equiv|in|notin|subset|subseteq|cup|cap|to|rightarrow|leftarrow|Rightarrow|forall|exists|cdot|times|div|oplus|binom|pmod|text|mathrm|mathbf|Pi|phi)\b|\\[A-Za-z]{2,}\s*[{_^]/;

function renderSafeInlineAndDisplay(raw: string): string {
  let text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\s*GATE\s+\d{4}\s+Computer\s+Science[^\n]*/gi, '')
    .replace(/\s*Page\s+\d+\s+of\s+\d+/gi, '')
    .replace(/\s*Organizing\s+Institute[^\n]*/gi, '');

  // PUA glyph replacements
  for (const [k, v] of Object.entries(PUA_MAP)) {
    if (text.includes(k)) {
      text = text.split(k).join(v);
    }
  }

  // Odia digits parsed as exponents from PDFs
  text = text
    .replace(/([A-Za-z0-9])\u0B30/g, '$1^0')
    .replace(/([A-Za-z0-9])\u0B31/g, '$1^1')
    .replace(/([A-Za-z0-9])\u0B32/g, '$1^2')
    .replace(/([A-Za-z0-9])\u0B33/g, '$1^3')
    .replace(/([A-Za-z0-9])\u0B34/g, '$1^4')
    .replace(/([A-Za-z0-9])\u0B35/g, '$1^5')
    .replace(/([A-Za-z0-9])\u0B36/g, '$1^6')
    .replace(/([A-Za-z0-9])\u0B37/g, '$1^7')
    .replace(/([A-Za-z0-9])\u0B38/g, '$1^8')
    .replace(/([A-Za-z0-9])\u0B39/g, '$1^9');

  // Protect fenced code blocks before normalizing LaTeX delimiters
  const codeBlocks: string[] = [];
  text = text.replace(
    /(```|~~~)([a-zA-Z0-9_\-+]*)[ \t]*\n([\s\S]*?)\1/g,
    (_, _fence, _lang, code: string) => {
      const idx = codeBlocks.length;
      codeBlocks.push(
        `<pre class="my-2 p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed"><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`
      );
      return `\uE010${idx}\uE011`;
    }
  );

  // Normalize \[ \] and \( \) outside code blocks
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, inner: string) => `$$${inner}$$`);
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_, inner: string) => `$${inner}$`);

  // Auto-wrap bare LaTeX commands (avoids Windows paths / escaped sequences)
  if (!text.includes('$') && !text.includes('\uE010') && LATEX_CMD_HINT.test(text)) {
    text = `$${text.trim()}$`;
  }

  const tokenRegex = /(\uE010\d+\uE011|\$\$[\s\S]*?\$\$|\$[^\s$\n](?:[^$\n]*?[^\s$\n])?\$)/g;
  const parts: string[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(escapeHtml(text.slice(lastIdx, match.index)).replace(/\n/g, '<br/>'));
    }

    const tokenStr = match[0];
    if (tokenStr.startsWith('\uE010') && tokenStr.endsWith('\uE011')) {
      const idx = parseInt(tokenStr.slice(1, -1), 10);
      parts.push(codeBlocks[idx] ?? '');
    } else if (tokenStr.startsWith('$$') && tokenStr.endsWith('$$')) {
      const math = tokenStr.slice(2, -2);
      try {
        parts.push(
          katex.renderToString(math, {
            displayMode: true,
            throwOnError: false,
            output: 'htmlAndMathml',
          })
        );
      } catch (_) {
        parts.push(escapeHtml(tokenStr));
      }
    } else if (tokenStr.startsWith('$') && tokenStr.endsWith('$')) {
      const inner = tokenStr.slice(1, -1);
      if (isCurrencyPair(inner, text, match.index + tokenStr.length)) {
        parts.push(escapeHtml(tokenStr));
      } else {
        try {
          parts.push(
            katex.renderToString(inner, {
              displayMode: false,
              throwOnError: false,
              output: 'htmlAndMathml',
            })
          );
        } catch (_) {
          parts.push(escapeHtml(tokenStr));
        }
      }
    }

    lastIdx = match.index + tokenStr.length;
  }

  if (lastIdx < text.length) {
    parts.push(escapeHtml(text.slice(lastIdx)).replace(/\n/g, '<br/>'));
  }

  return parts.join('');
}

export const MathText: React.FC<MathTextProps> = ({ content, className = '' }) => {
  const renderedHtml = useMemo(() => {
    if (!content || typeof content !== 'string') return '';
    try {
      return renderSafeInlineAndDisplay(content);
    } catch (err) {
      console.warn('MathText error:', err);
      return escapeHtml(content).replace(/\n/g, '<br/>');
    }
  }, [content]);

  if (!content || typeof content !== 'string') {
    return <span className={className}>{content || ''}</span>;
  }

  return (
    <span
      className={`katex-math-wrapper inline ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
};
