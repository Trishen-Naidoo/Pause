export type MessageBlock =
  | { type: 'rule' }
  | { type: 'heading' | 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] };

export interface InlinePart {
  text: string;
  style: 'plain' | 'bold' | 'code';
}

const RULE = /^---+$/;
const HEADING = /^#{1,6}\s+(.+)$/;
const BULLET = /^[-*•]\s+(.+)$/;
const NUMBERED = /^\d+[.)]\s+(.+)$/;

function parseLine(line: string): MessageBlock {
  if (RULE.test(line)) return { type: 'rule' };
  const heading = HEADING.exec(line);
  if (heading) return { type: 'heading', text: heading[1] };
  const bullet = BULLET.exec(line);
  if (bullet) return { type: 'list', ordered: false, items: [bullet[1]] };
  const numbered = NUMBERED.exec(line);
  if (numbered) return { type: 'list', ordered: true, items: [numbered[1]] };
  return { type: 'paragraph', text: line };
}

/** Splits an AI reply into headings, lists, dividers and paragraphs. */
export function parseMessage(text: string): MessageBlock[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  return lines.reduce<MessageBlock[]>((blocks, line, index) => {
    if (!line) return blocks;
    const next = parseLine(line);
    const prev = blocks.at(-1);
    const follows = index > 0 && lines[index - 1] !== '';

    if (prev?.type === 'paragraph' && next.type === 'paragraph' && follows) {
      return [...blocks.slice(0, -1), { ...prev, text: `${prev.text} ${next.text}` }];
    }
    if (prev?.type === 'list' && next.type === 'list' && prev.ordered === next.ordered) {
      return [...blocks.slice(0, -1), { ...prev, items: [...prev.items, ...next.items] }];
    }
    return [...blocks, next];
  }, []);
}

/** Splits one line into plain, **bold** and `code` parts. */
export function splitInline(text: string): InlinePart[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .filter(Boolean)
    .map((part): InlinePart => {
      if (/^\*\*[^*]+\*\*$/.test(part)) return { text: part.slice(2, -2), style: 'bold' };
      if (/^`[^`]+`$/.test(part)) return { text: part.slice(1, -1), style: 'code' };
      return { text: part, style: 'plain' };
    });
}
