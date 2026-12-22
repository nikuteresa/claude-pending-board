import { expect, test } from 'claude-code/testing'
import type { On, UiPane } from 'claude-code'
import type { Engine } from 'claude-code/testing'

import type { Item } from '../types'
import { localeFromLanguage } from './i18n/index'

const PANE = {
  plugin: 'pending-board',
  component: 'Pane',
  requestId: 'pending-board',
  props: {
    title: 'Pending board',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const BAND = {
  plugin: 'pending-board',
  component: 'AbovePrompt',
  props: { hasSurvey: false, bodyColumns: 80 },
} as const

type StandIn = {
  /** $.ui.open に渡された引数が溜まる */
  opened?: unknown[]
  /** $.ui.panes が返す、開いている pane */
  panes?: UiPane[]
  /** session をまたいで残る保存先の代役 */
  store?: Map<string, unknown>
  sessionId?: string
  /** $.tool.register に渡された引数が溜まる */
  registeredTools?: { name: string; description: string; inputSchema?: unknown }[]
  /** Claude Code の settings の language。locale: auto はここから決まる */
  language?: string
  /** $.clock.now が答える前に待つ処理。解決の途中に別の操作を割り込ませるのに使う */
  waitForClock?: () => Promise<void>
}

const standInForEngine = (
  on: On,
  {
    opened = [],
    panes = [],
    store = new Map<string, unknown>(),
    sessionId = 's1',
    registeredTools = [],
    language = 'japanese',
    waitForClock = async () => {},
  }: StandIn = {},
) => {
  on('settings.read', () => ({ value: { language } }))
  on('session.id', () => ({ value: sessionId }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('command.register', () => ({ value: { command: 'pending' } }))
  on('tool.register', (_, e) => {
    registeredTools.push(e)
    return { value: { tool: `mcp__pending-board__${e.name}` } }
  })
  on('ui.open', (_, e) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({ value: panes }))
  on('clock.now', async () => {
    await waitForClock()
    return { value: 0 }
  })
}

const startSession = async ($: Engine, on: On) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
}

const runPending = ($: Engine, args: string) =>
  $.command.run({
    command: 'pending',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 160 },
  })

// 項目の追加と解決は Claude が tool で行う。テストの下ごしらえもその経路を通す
const addByClaude = (
  $: Engine,
  kind: 'decision' | 'info',
  title: string,
  options?: { label: string; isRecommended?: boolean }[],
) => $.tool.call({ tool: 'mcp__pending-board__add', kind, title, options } as any)

const resolveByClaude = ($: Engine, id: string, resolution?: string) =>
  $.tool.call({ tool: 'mcp__pending-board__resolve', id, resolution } as any)

// テストの好きな時点まで処理を止めておくための Promise
const createGate = () => {
  let resolve = () => {}
  const promise = new Promise<void>(done => {
    resolve = done
  })
  return { promise, resolve }
}

const listByClaude = ($: Engine) => $.tool.call({ tool: 'mcp__pending-board__list' } as any)

for (const surface of ['terminal', 'desktop'] as const) {
  test(`items Claude added move from Pending to Resolved (${surface})`, async ($, on) => {
    standInForEngine(on)

    await addByClaude($, 'decision', 'DB は MySQL のままにするか')
    await addByClaude($, 'info', '本番データは触らない')

    const ui = await $.ui.mount({ ...PANE, surface })

    expect((await ui.find({ type: 'Text', text: /MySQL/ }))?.text).toBe('DB は MySQL のままにするか')
    expect((await ui.find({ type: 'Text', text: /本番データ/ }))?.text).toBe('本番データは触らない')

    await ui.press({ key: 'resolve-#1' })
    expect(await ui.find({ type: 'Text', text: /MySQL/ })).toBeUndefined()

    await ui.press({ key: 'tab-resolved' })
    expect((await ui.find({ type: 'Text', text: /MySQL/ }))?.text).toBe('DB は MySQL のままにするか')
    expect(await ui.find({ type: 'Text', text: /本番データ/ })).toBeUndefined()

    await ui.unmount()
  })
}

test('/pending only opens the board, and says so when given arguments', async ($, on) => {
  const opened: unknown[] = []
  standInForEngine(on, { opened })

  await addByClaude($, 'decision', 'ブランチ名')

  const openedText = 'Pending board を開きました。'
  const ignoredReply = {
    text: `${openedText}\n引数は使いません。項目の追加と解決は Claude が行い、パネルからも選択・解決できます。`,
    isTextDisplayOnly: true,
  }
  expect(await runPending($, '')).toEqual({ text: openedText, isTextDisplayOnly: true })
  expect(await runPending($, 'add DB 名')).toMatchObject(ignoredReply)
  expect(await runPending($, 'resolve #1 feature/foo')).toMatchObject(ignoredReply)

  expect(opened).toHaveLength(3)
  expect(opened[0]).toMatchObject({ id: 'pending-board', focus: true, closeOnEscape: true })
  const listed = await listByClaude($)
  expect(listed.result).toBe('#1 [pending] [decision] ブランチ名')
})

test('the add tool returns the new id and the list tool shows it', async ($, on) => {
  standInForEngine(on)

  const added = await addByClaude($, 'decision', 'ブランチ名')
  expect(added.result).toBe('added #1')

  const listed = await listByClaude($)
  expect(listed.result).toBe('#1 [pending] [decision] ブランチ名')

  const missing = await resolveByClaude($, '#9')
  expect(missing.deny ?? missing.text).toBe('no pending item #9 (ids look like "#3"; call list to check)')
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the band keeps the pending count and opens the board as a modal (${surface})`, async ($, on) => {
    const opened: unknown[] = []
    standInForEngine(on, { opened })

    await addByClaude($, 'decision', 'ブランチ名')
    await addByClaude($, 'info', '本番データは触らない')
    await addByClaude($, 'decision', 'DB 名')
    await resolveByClaude($, '#3', 'app_db')

    const band = await $.ui.mount({ ...BAND, surface } as any)

    expect((await band.find({ type: 'Text', text: /決定待ち/ }))?.text).toBe('◆ 決定待ち 1')
    expect((await band.find({ type: 'Text', text: /情報/ }))?.text).toBe('● 情報 1')
    expect(opened).toHaveLength(0)

    await band.press({ key: 'toggle-board' })
    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({ id: 'pending-board', focus: true, closeOnEscape: true })

    await band.unmount()
  })

  test(`the band says nothing is pending when every item is resolved (${surface})`, async ($, on) => {
    standInForEngine(on)

    await addByClaude($, 'decision', 'ブランチ名')
    await resolveByClaude($, '#1', 'feature/foo')

    const band = await $.ui.mount({ ...BAND, surface } as any)

    expect((await band.find({ type: 'Text', text: /未決/ }))?.text).toBe('✓ 未決なし')
    await band.unmount()
  })
}

for (const { state, isShown, expected } of [
  { state: 'shown', isShown: true, expected: { opened: 0, closed: 1 } },
  { state: 'behind another pane', isShown: false, expected: { opened: 1, closed: 0 } },
]) {
  for (const title of [undefined, 'ブランチ名']) {
    test(`pressing the band while the board is ${state} (${title ? 'one item' : 'nothing'} pending)`, async ($, on) => {
      const opened: unknown[] = []
      const closed: unknown[] = []
      const board = { id: 'pending-board', title: 'Pending board', isShown, isFocused: false, isPlaced: true }
      standInForEngine(on, { opened, panes: [board] })
      on('ui.close', (_, e) => {
        closed.push(e)
        return { value: undefined }
      })

      if (title) await addByClaude($, 'decision', title)
      const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
      await band.press({ key: 'toggle-board' })
      await band.unmount()

      expect({ opened: opened.length, closed: closed.length }).toEqual(expected)
    })
  }
}

test('discuss closes the board and inserts a reference to the item into the prompt', async ($, on) => {
  standInForEngine(on)
  const filled: unknown[] = []
  on('ui.close', () => ({ value: undefined }))
  on('prompt.fill', (_, e) => {
    filled.push(e)
    return { isFilled: true }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'discuss-#1' })

  expect(filled).toHaveLength(1)
  expect(filled[0]).toMatchObject({ text: '#1「ブランチ名」について、', mode: 'insert' })
  await ui.unmount()
})

test('discuss falls back to the clipboard when the prompt box cannot take the text', async ($, on) => {
  standInForEngine(on)
  const copied: unknown[] = []
  on('ui.close', () => ({ value: undefined }))
  on('prompt.fill', () => ({ isFilled: false, reason: 'no_composer' }))
  on('ui.copy', (_, e) => {
    copied.push(e)
    return { value: { isCopied: true } }
  })
  on('ui.toast', () => ({ value: undefined }))

  await addByClaude($, 'decision', 'ブランチ名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'discuss-#1' })

  expect(copied[0]).toMatchObject({ text: '#1「ブランチ名」について、' })
  await ui.unmount()
})

test('a prompt mentioning #n carries that item to the model as context', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  await addByClaude($, 'info', '本番データは触らない')
  await $.prompt.submit({ text: '#1 は feature/foo で', wait: false } as any)

  expect(submitted.at(-1)?.context).toEqual(['Pending board の項目: #1 [pending] [decision] ブランチ名'])
})

test('a full-width ＃n typed through an IME is recognized too', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  await addByClaude($, 'decision', 'DB 名')
  await $.prompt.submit({ text: '＃２ は app_db で', wait: false } as any)

  expect(submitted.at(-1)?.context).toEqual(['Pending board の項目: #2 [pending] [decision] DB 名'])
})

test('a resumed session gets back the items it stored under its id', async ($, on) => {
  const store = new Map<string, unknown>([
    ['items:s1', [{ id: '#1', kind: 'decision', title: 'ブランチ名', status: 'pending', createdAt: 0 }]],
  ])
  standInForEngine(on, { store, sessionId: 's1' })
  await startSession($, on)

  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
  expect((await band.find({ type: 'Text', text: /決定待ち/ }))?.text).toBe('◆ 決定待ち 1')
  await band.unmount()
})

test('adding an item saves it under the session id', async ($, on) => {
  const store = new Map<string, unknown>()
  standInForEngine(on, { store, sessionId: 's9' })

  await addByClaude($, 'decision', 'ブランチ名')

  expect(store.get('items:s9')).toMatchObject([{ id: '#1', title: 'ブランチ名' }])
  expect(store.get('sessions')).toEqual(['s9'])
})

test('the ask button sends the pending decisions to Claude as the person\'s request', async ($, on) => {
  standInForEngine(on)
  const submitted: { text: string; asUser?: boolean }[] = []
  on('ui.close', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  await addByClaude($, 'info', '本番データは触らない')
  await addByClaude($, 'decision', 'DB 名')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'ask' } as any)).toBeDefined()
  await ui.press({ key: 'ask' })

  const request = submitted.at(-1)?.text ?? ''
  expect(submitted).toHaveLength(1)
  expect(request).toContain('#1, #3')
  expect(request).not.toContain('#2')
  expect(request).toContain('AskUserQuestion')
  await ui.unmount()
})

test('the ask button is hidden while no decision is pending', async ($, on) => {
  standInForEngine(on)

  await addByClaude($, 'info', '本番データは触らない')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'ask' } as any)).toBeUndefined()
  await ui.unmount()
})

test('resolving by hand in the panel is reported to Claude once, on the next message', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'resolve-#1' })
  await ui.unmount()

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  await $.prompt.submit({ text: 'さらに次へ', wait: false } as any)

  expect(submitted[0]?.context).toEqual([
    'Pending board: ユーザーがパネルで手動で解決済みにした（決定内容の記録なし）。閉じたものとして扱い、resolve し直さないこと: ' +
      '#1 [resolved by user] [decision] ブランチ名',
  ])
  expect(submitted[1]?.context ?? []).toEqual([])
})

test('the resolve tool on an item the user already resolved says so instead of denying', async ($, on) => {
  standInForEngine(on)

  await addByClaude($, 'decision', 'ブランチ名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'resolve-#1' })
  await ui.unmount()

  const resolved = await resolveByClaude($, '#1')
  expect(resolved.result).toBe('already resolved, nothing to do: #1 [resolved by user] [decision] ブランチ名')

  const listed = await listByClaude($)
  expect(listed.result).toBe('#1 [resolved by user] [decision] ブランチ名')
})

const ADD_DENY =
  'invalid arguments: kind must be "decision" or "info", title a string, and options an array of ' +
  '2 to 4 { label: string, isRecommended?: boolean } with non-empty, distinct labels and at most one recommended'

// tool.call には schema で検証される前の引数が届くので、形の合わない引数は保存せずに断る
test('the tools deny arguments that do not fit their schema', async ($, on) => {
  standInForEngine(on)

  const added = await $.tool.call({ tool: 'mcp__pending-board__add', kind: 'foo', title: 'bad kind' } as any)
  expect(added.deny).toBe(ADD_DENY)

  const badOptions = await $.tool.call({
    tool: 'mcp__pending-board__add',
    kind: 'decision',
    title: 'bad options',
    options: [{ label: 3 }, { label: 'b' }],
  } as any)
  expect(badOptions.deny).toBe(ADD_DENY)

  const emptyLabel = await $.tool.call({
    tool: 'mcp__pending-board__add',
    kind: 'decision',
    title: 'empty label',
    options: [{ label: ' ' }, { label: 'b' }],
  } as any)
  expect(emptyLabel.deny).toBe(ADD_DENY)

  const addWithOptions = (labels: string[]) =>
    $.tool.call({
      tool: 'mcp__pending-board__add',
      kind: 'decision',
      title: 'options',
      options: labels.map(label => ({ label })),
    } as any)
  expect((await addWithOptions(['a'])).deny).toBe(ADD_DENY)
  expect((await addWithOptions(['a', 'b', 'c', 'd', 'e'])).deny).toBe(ADD_DENY)
  expect((await addWithOptions(['a', 'a'])).deny).toBe(ADD_DENY)
  expect((await addWithOptions(['a', 'a '])).deny).toBe(ADD_DENY)

  const twoRecommended = await addByClaude($, 'decision', 'two recommended', [
    { label: 'a', isRecommended: true },
    { label: 'b', isRecommended: true },
  ])
  expect(twoRecommended.deny).toBe(ADD_DENY)

  const resolved = await $.tool.call({ tool: 'mcp__pending-board__resolve', id: 3 } as any)
  expect(resolved.deny).toBe('invalid arguments: id must be a string like "#3"')

  const listed = await listByClaude($)
  expect(listed.result).toBe('(empty)')
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`an English language setting shows the board in English (${surface})`, async ($, on) => {
    standInForEngine(on, { language: 'english' })

    await addByClaude($, 'decision', 'Branch name')
    await addByClaude($, 'info', 'Do not touch production data')

    const band = await $.ui.mount({ ...BAND, surface } as any)
    expect((await band.find({ type: 'Text', text: /Decisions/ }))?.text).toBe('◆ Decisions 1')
    expect((await band.find({ type: 'Text', text: /Info/ }))?.text).toBe('● Info 1')
    await band.unmount()

    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Button', key: 'resolve-#1', label: 'Mark resolved' } as any)).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'ask', label: '◆ Answer 1 pending decision' } as any)).toBeDefined()
    await ui.unmount()
  })
}

test('locale: en in the plugin options wins over a Japanese language setting', { options: { locale: 'en' } }, async ($, on) => {
  const registered: NonNullable<StandIn['registeredTools']> = []
  standInForEngine(on, { registeredTools: registered, language: 'japanese' })
  await startSession($, on)

  expect(registered.find(tool => tool.name === 'add')?.description).toStartWith('Add an item to the Pending board')
  expect(registered.find(tool => tool.name === 'resolve')?.inputSchema).toMatchObject({
    properties: { id: { description: 'Item id as shown by add/list, e.g. "#3"' } },
  })
  expect(await runPending($, '')).toMatchObject({ text: 'Opened the Pending board.' })
})

test('the language setting maps to ja only when it names Japanese', () => {
  expect(localeFromLanguage('japanese')).toBe('ja')
  expect(localeFromLanguage('Japanese')).toBe('ja')
  expect(localeFromLanguage('ja')).toBe('ja')
  expect(localeFromLanguage('日本語')).toBe('ja')
  expect(localeFromLanguage('ja-JP')).toBe('ja')
  expect(localeFromLanguage('english')).toBe('en')
  expect(localeFromLanguage('javanese')).toBe('en')
  expect(localeFromLanguage(undefined)).toBe('en')
})

test('a slash command line does not use up the manual-resolution notice', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'resolve-#1' })
  await ui.unmount()

  await $.prompt.submit({ text: '/pending', command: { name: 'pending', args: '' }, wait: false } as any)
  await $.prompt.submit({ text: '次へ', wait: false } as any)

  expect(submitted[0]?.context ?? []).toEqual([])
  expect(submitted[1]?.context?.[0]).toContain('#1 [resolved by user] [decision] ブランチ名')
})

test('the unreported mark is stored, so a resumed session still reports it, and is cleared once reported', async ($, on) => {
  const store = new Map<string, unknown>()
  standInForEngine(on, { store })
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'resolve-#1' })
  await ui.unmount()
  expect(store.get('items:s1')).toMatchObject([{ id: '#1', isUnreported: true }])

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  expect((store.get('items:s1') as { isUnreported?: boolean }[])[0]?.isUnreported).toBeUndefined()
})

test('resolutions by Claude are not reported as manual ones, and resolving again is a no-op', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名')
  expect((await resolveByClaude($, '#1', 'feature/foo')).result).toBe('resolved #1')
  expect((await resolveByClaude($, '#1')).result).toBe('already resolved, nothing to do: #1 [resolved] [decision] ブランチ名 → feature/foo')

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  expect(submitted.at(-1)?.context ?? []).toEqual([])
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the Resolved tab shows only a marker for items the user resolved (${surface})`, async ($, on) => {
    standInForEngine(on)

    await addByClaude($, 'decision', 'ブランチ名')
    await addByClaude($, 'decision', 'DB 名')
    await resolveByClaude($, '#1', 'feature/foo')

    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'resolve-#2' })
    await ui.press({ key: 'tab-resolved' })

    expect((await ui.find({ type: 'Text', text: /feature\/foo/ }))?.text).toBe('✓ feature/foo')
    expect((await ui.findAll({ type: 'Text', text: /ユーザーが解決/ } as any)).map((node: { text: string }) => node.text)).toEqual([
      '✓ [ユーザーが解決]',
    ])
    await ui.unmount()
  })
}

const BRANCH_OPTIONS = [{ label: 'feature/foo', isRecommended: true }, { label: 'feature/bar' }]

test('the add tool tells Claude it can take 2 to 4 options', async ($, on) => {
  const registered: NonNullable<StandIn['registeredTools']> = []
  standInForEngine(on, { registeredTools: registered })
  await startSession($, on)

  expect(registered.find(tool => tool.name === 'add')?.inputSchema).toMatchObject({
    properties: { options: { type: 'array', minItems: 2, maxItems: 4, items: { required: ['label'] } } },
  })
})

test('options given to the add tool show up in the list for Claude, the recommended one starred', async ($, on) => {
  standInForEngine(on)

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  await addByClaude($, 'decision', 'DB 名', [])

  const listed = await listByClaude($)
  expect(listed.result).toBe(
    ['#1 [pending] [decision] ブランチ名 options: feature/foo* | feature/bar', '#2 [pending] [decision] DB 名'].join('\n'),
  )
})

test('a decision with options shows a button per option instead of "Mark resolved"', async ($, on) => {
  standInForEngine(on)

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  await addByClaude($, 'decision', 'DB 名')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'choose-#1-0', label: '★ feature/foo' } as any)).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'choose-#1-1', label: 'feature/bar' } as any)).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'discuss-#1' } as any)).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'resolve-#1' } as any)).toBeUndefined()
  // options の無い決定待ちは従来どおり
  expect(await ui.find({ type: 'Button', key: 'resolve-#2' } as any)).toBeDefined()
  await ui.unmount()
})

test('pressing an option resolves the item with it, and Claude hears about it once on the next message', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'choose-#1-1' })
  expect(await ui.find({ type: 'Text', text: /ブランチ名/ })).toBeUndefined()

  await ui.press({ key: 'tab-resolved' })
  expect((await ui.find({ type: 'Text', text: /feature\/bar/ }))?.text).toBe('✓ feature/bar [ユーザーが選択]')
  await ui.unmount()

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  await $.prompt.submit({ text: 'さらに次へ', wait: false } as any)

  expect(submitted[0]?.context).toEqual([
    'Pending board: ユーザーがパネルで選択肢「feature/bar」を選んで解決した。この選択に沿って進め、resolve し直さないこと: ' +
      '#1 [resolved by user] [decision] ブランチ名 options: feature/foo* | feature/bar → feature/bar',
  ])
  expect(submitted[1]?.context ?? []).toEqual([])
})

test('the send button hands all the answers to Claude at once, and goes away once they are sent', async ($, on) => {
  standInForEngine(on)
  const submitted: { text: string; context?: readonly string[] }[] = []
  on('ui.close', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  await addByClaude($, 'decision', 'DB 名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'send-answers' } as any)).toBeUndefined()

  await ui.press({ key: 'choose-#1-1' })
  await ui.press({ key: 'resolve-#2' })
  expect(submitted).toHaveLength(0)
  expect(await ui.find({ type: 'Button', key: 'send-answers', label: '✓ 回答 2 件を送る' } as any)).toBeDefined()

  await ui.press({ key: 'send-answers' })
  expect(submitted).toHaveLength(1)
  expect(submitted[0]?.text).toBe(
    [
      'Pending board で次の項目を解決した。「→」の後が答えなので、それに沿って進めて。「→」の無い項目は、決定内容を記録せずに閉じただけ（どれも解決済みなので resolve し直さない）。',
      '#1 [resolved by user] [decision] ブランチ名 options: feature/foo* | feature/bar → feature/bar',
      '#2 [resolved by user] [decision] DB 名',
    ].join('\n'),
  )
  expect(await ui.find({ type: 'Button', key: 'send-answers' } as any)).toBeUndefined()
  await ui.unmount()

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  expect(submitted[1]?.context ?? []).toEqual([])
})

test('the ask button also hands over the answers already chosen in the panel', async ($, on) => {
  standInForEngine(on)
  const submitted: { text: string }[] = []
  on('ui.close', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  await addByClaude($, 'decision', 'DB 名')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'choose-#1-1' })
  await ui.press({ key: 'ask' })

  expect(submitted).toHaveLength(1)
  expect(submitted[0]?.text).toContain('#1 [resolved by user] [decision] ブランチ名')
  expect(submitted[0]?.text).toContain('Pending board の決定待ち #2 を AskUserQuestion で質問して')
  expect(await ui.find({ type: 'Button', key: 'send-answers' } as any)).toBeUndefined()
  await ui.unmount()
})

test('an option pressed while Claude is resolving the same item is kept', async ($, on) => {
  const claudeStarted = createGate()
  const claudeMayGoOn = createGate()
  let shouldHold = false
  standInForEngine(on, {
    waitForClock: async () => {
      if (!shouldHold) return
      shouldHold = false
      claudeStarted.resolve()
      await claudeMayGoOn.promise
    },
  })

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  shouldHold = true
  const resolving = resolveByClaude($, '#1', 'feature/foo')
  await claudeStarted.promise
  await ui.press({ key: 'choose-#1-1' })
  claudeMayGoOn.resolve()

  expect((await resolving).result).toStartWith('already resolved, nothing to do: #1 [resolved by user]')
  expect((await listByClaude($)).result).toEndWith('→ feature/bar')
  await ui.unmount()
})

test('a choice is still reported when saving it fails', async ($, on) => {
  let isDiskFull = false
  class FillableStore extends Map<string, unknown> {
    override set(key: string, value: unknown) {
      if (isDiskFull) throw new Error('disk full')
      return super.set(key, value)
    }
  }
  const store = new FillableStore()
  standInForEngine(on, { store })
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  const savedBefore = store.get('items:s1')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  isDiskFull = true
  await ui.press({ key: 'choose-#1-1' }).catch(() => {})
  isDiskFull = false
  expect(store.get('items:s1')).toEqual(savedBefore)
  await ui.unmount()

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  expect(submitted[0]?.context?.[0]).toContain('「feature/bar」を選んで解決した')
})

test('answers waiting to be sent are not sent twice, and stay stored until they arrive', async ($, on) => {
  const store = new Map<string, unknown>()
  standInForEngine(on, { store })
  const sendStarted = createGate()
  const claudeIsIdle = createGate()
  const submitted: { text: string; context?: readonly string[] }[] = []
  on('ui.close', () => ({ value: undefined }))
  on('prompt.submit', async (_, e) => {
    submitted.push(e)
    if (submitted.length === 1) {
      sendStarted.resolve()
      await claudeIsIdle.promise
    }
    return { text: e.text }
  })
  const isStoredUnreported = () => (store.get('items:s1') as Item[])[0]?.isUnreported

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'choose-#1-1' })
  const sending = ui.press({ key: 'send-answers' })
  await sendStarted.promise

  expect(await ui.find({ type: 'Button', key: 'send-answers' } as any)).toBeUndefined()
  await $.prompt.submit({ text: '別の話', wait: false } as any)
  expect(submitted[1]?.context ?? []).toEqual([])
  expect(isStoredUnreported()).toBe(true)

  claudeIsIdle.resolve()
  await sending
  expect(isStoredUnreported()).toBeUndefined()
  await ui.unmount()
})

test('answers whose send was dropped can be sent again', async ($, on) => {
  standInForEngine(on)
  on('ui.close', () => ({ value: undefined }))
  on('prompt.submit', () => ({ drop: 'blocked' }))

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'choose-#1-0' })
  await ui.press({ key: 'send-answers' })

  expect(await ui.find({ type: 'Button', key: 'send-answers' } as any)).toBeDefined()
  await ui.unmount()
})

test('options are saved with only their known fields', async ($, on) => {
  const store = new Map<string, unknown>()
  standInForEngine(on, { store, sessionId: 's1' })

  await addByClaude($, 'decision', 'ブランチ名', [
    { label: 'feature/foo', isRecommended: true, description: '余分' } as any,
    { label: 'feature/bar' },
  ])

  expect(store.get('items:s1')).toMatchObject([
    { options: [{ label: 'feature/foo', isRecommended: true }, { label: 'feature/bar' }] },
  ])
  expect((store.get('items:s1') as Item[])[0]?.options?.[0]).not.toHaveProperty('description')
})

test('a resumed session shows the option buttons of the items it stored', async ($, on) => {
  const stored = {
    id: '#1',
    kind: 'decision',
    title: 'ブランチ名',
    options: [{ label: 'feature/foo', isRecommended: true }],
    status: 'pending',
    createdAt: 0,
  }
  standInForEngine(on, { store: new Map<string, unknown>([['items:s1', [stored]]]), sessionId: 's1' })
  await startSession($, on)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Button', key: 'choose-#1-0', label: '★ feature/foo' } as any)).toBeDefined()
  await ui.unmount()
})

test('an info item with options shows the option buttons too, and pressing one resolves it', async ($, on) => {
  standInForEngine(on)
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  await addByClaude($, 'info', '本番データは触らない', [{ label: '了解' }, { label: '例外あり' }])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'resolve-#1' } as any)).toBeUndefined()
  await ui.press({ key: 'choose-#1-0' })
  await ui.unmount()

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  expect(submitted[0]?.context).toEqual([
    'Pending board: ユーザーがパネルで選択肢「了解」を選んで解決した。この選択に沿って進め、resolve し直さないこと: ' +
      '#1 [resolved by user] [info] 本番データは触らない options: 了解 | 例外あり → 了解',
  ])
})

test('pressing an option on an item Claude already resolved only says so in a toast', async ($, on) => {
  standInForEngine(on)
  const toasts: unknown[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  const submitted: { context?: readonly string[] }[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e)
    return { text: e.text }
  })

  // 押した Button の onPress が走る直前に Claude が解決する。古い表示のまま押した状況を作る
  on('ui.press', { plugin: 'pending-board', element: 'choose-#1-1' }, async (_, e, next) => {
    await resolveByClaude($, '#1', 'feature/foo')
    return next(e)
  })

  await addByClaude($, 'decision', 'ブランチ名', BRANCH_OPTIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'choose-#1-1' })
  await ui.unmount()

  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toMatchObject({ text: '#1 は既に feature/foo で解決済みです' })
  const listed = await listByClaude($)
  expect(listed.result).toBe('#1 [resolved] [decision] ブランチ名 options: feature/foo* | feature/bar → feature/foo')

  await $.prompt.submit({ text: '次へ', wait: false } as any)
  expect(submitted[0]?.context ?? []).toEqual([])
})
