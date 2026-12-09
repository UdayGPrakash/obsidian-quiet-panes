// What a folder holds, for the question asked before it is deleted. Everything is counted,
// not only the notes the navigator shows: hidden notes and attachments go to the trash too.
// Folders are recognised by their `children`, so this needs nothing from Obsidian.
export function countContents(folder) {
  const counts = { notes: 0, others: 0 };
  const walk = (f) => {
    for (const child of f.children ?? []) {
      if (Array.isArray(child.children)) walk(child);
      else if (String(child.extension ?? '').toLowerCase() === 'md') counts.notes++;
      else counts.others++;
    }
  };
  walk(folder);
  return counts;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function trashSummary(kind, { notes, others }) {
  if (!notes && !others) return `The ${kind} is empty. It moves to the trash.`;
  const parts = [notes && plural(notes, 'note'), others && plural(others, notes ? 'other file' : 'file')].filter(Boolean);
  return `It moves to the trash with everything inside it: ${parts.join(' and ')}.`;
}
