import type { Item } from '../../types'

// 文言の key と値の型はこの表から決まる（ja.ts は同じ形で書く）
export const en = {
  'kind.decision': 'Decision',
  'kind.info': 'Info',

  'band.decisions': (count: number) => `Decisions ${count}`,
  'band.infos': (count: number) => `Info ${count}`,
  'band.toggle': '▸ Open/close',
  'band.nothingPending': 'Nothing pending',

  'pane.close': 'Close (Esc)',
  'pane.askDecisions': (count: number) => `Answer ${count} pending ${count === 1 ? 'decision' : 'decisions'}`,
  'pane.emptyPending': 'Nothing is pending',
  'pane.emptyResolved': 'No resolved items yet',
  'pane.discuss': 'Discuss',
  'pane.resolve': 'Mark resolved',
  'pane.sendAnswers': (count: number) => `Send ${count} ${count === 1 ? 'answer' : 'answers'}`,
  'pane.resolvedByUser': '[resolved by user]',
  'pane.chosenByUser': '[chosen by user]',

  'command.description': 'Open the Pending board',
  'command.opened': 'Opened the Pending board.',
  'command.argsIgnored': 'Arguments are ignored: Claude adds and resolves items, and you can choose an option or mark one resolved in the panel.',

  'tool.addDescription': [
    'Add an item to the Pending board panel shown beside the user, and return its id. Use it proactively:',
    '- When a question comes up that the user has to decide, add it with kind: "decision" at the same time as asking in the conversation. Always add one when your reply ends with a question ("Should I…?", "Which one…?").',
    '- Add important information that must not get lost later (constraints, assumptions, caveats, the user\'s policies) with kind: "info". When your reply says "unverified", "expected", "note", "important" or "can\'t say for sure", add that content.',
    '- When an item has choices (a decision, or an info item the user can respond to), put 2 to 4 of them in options, each with a different label. Mark one recommended option with isRecommended: true, and keep only the background in detail. The user answers by pressing an option in the panel.',
    '- One item, one question. Do not mix several questions into one item; if they are mixed, add them again separately (resolving one would otherwise close the other too).',
    '- Do not add the same question twice. If you do not know the id, check with list.',
    '- The panel serves as the list, so there is no need to repeat open items at the end of the conversation.',
  ].join('\n'),
  'tool.addTitle': 'The point, in one line',
  'tool.addDetail': 'Background, etc. (optional)',
  'tool.addOptions': '2 to 4 choices with different labels, for either kind. The user answers by pressing one in the panel (optional)',
  'tool.addOptionLabel': 'What the choice says. It is recorded as the resolution when chosen',
  'tool.addOptionRecommended': 'true for the one option you recommend',
  'tool.resolveDescription': [
    'Move a Pending board item to resolved.',
    '- When the user answers a decision, resolve it with the decision in resolution.',
    '- Resolve an info item once its content has been applied or is no longer needed.',
  ].join('\n'),
  'tool.resolveId': 'Item id as shown by add/list, e.g. "#3"',
  'tool.resolveResolution': 'What was decided (for a decision)',
  'tool.listDescription': 'Return every Pending board item. Use it to look up ids or check for duplicates.',

  // Claude だけが読む注記と、ユーザーの発言として送る依頼
  'note.mention': (formatted: string) => `Pending board item: ${formatted}`,
  'note.manualResolution': (formatted: string) =>
    `Pending board: the user marked this item as resolved by hand in the panel (no decision recorded). Treat it as closed and do not resolve it again: ${formatted}`,
  'note.userChoice': (choice: string, formatted: string) =>
    `Pending board: the user chose the option "${choice}" in the panel and resolved this item. Proceed with that choice and do not resolve it again: ${formatted}`,
  'ask.request': (ids: string, batchSize: number) =>
    `Ask me about the pending decisions ${ids} on the Pending board with AskUserQuestion ` +
    `(up to ${batchSize} per call; use an item's options as the choices if it has them, otherwise draw them from the conversation). ` +
    'Resolve each answered item with its resolution.',
  'answers.request': 'I resolved these items on the Pending board. The text after "→" is my answer; go on with it. Items without "→" were closed with no decision recorded (all are already resolved, so do not resolve them again).',

  'discuss.reference': (item: Item) => `About ${item.id} "${item.title}": `,
  'discuss.copied': (id: string) => `Copied a reference to ${id}`,

  'choose.alreadyResolved': (id: string, resolution: string | undefined) =>
    resolution ? `${id} was already resolved as ${resolution}` : `${id} was already resolved`,
}

export type Messages = typeof en
