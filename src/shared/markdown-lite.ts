function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInline(str: string): string {
  return escapeHtml(str)
    .replace(/`([^`]+)`/g, '<code class="tans-md-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/**
 * Safe, zero-dependency Markdown renderer for AI sentence breakdown & summaries.
 */
export function renderMarkdownLite(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      closeList();
      html.push(`<h4 class="tans-md-h">${formatInline(headingMatch[1])}</h4>`);
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/) || line.match(/^\d+\.\s+(.+)$/);
    if (bulletMatch) {
      if (!inList) {
        html.push('<ul class="tans-md-ul">');
        inList = true;
      }
      html.push(`<li>${formatInline(bulletMatch[1])}</li>`);
      continue;
    }

    closeList();
    html.push(`<p class="tans-md-p">${formatInline(line)}</p>`);
  }

  closeList();
  return html.join('');
}
