/** decision: ユーザーに決めてほしいこと / info: 流れると困る重要情報 */
export type ItemKind = 'decision' | 'info'

export type ItemStatus = 'pending' | 'resolved'

/** model: Claude が resolve tool で解決 / user: ユーザーがパネルのボタンで解決 */
export type ResolvedBy = 'model' | 'user'

/** 項目の選択肢。パネルで押すと、その label を決定内容として解決する */
export type ItemOption = { label: string; isRecommended?: boolean }

export type Item = {
  id: string
  kind: ItemKind
  title: string
  detail?: string
  /** 選択肢（decision と info のどちらにも付けられる）。省略可能なので、この項目が入る前に保存された値もそのまま読める */
  options?: ItemOption[]
  status: ItemStatus
  /** 決定内容。選択肢で答えた info にも入る。「解決にする」で閉じた項目には無い */
  resolution?: string
  createdAt: number
  resolvedAt?: number
  /** 誰が解決したか。この項目が入る前に保存された値には無い */
  resolvedBy?: ResolvedBy
  /** パネルで手動解決し、まだ Claude に伝えていない */
  isUnreported?: boolean
}

export type Tab = ItemStatus

/** 帯・パネル・Claude に送る文の言語 */
export type Locale = 'ja' | 'en'

declare module 'claude-code' {
  interface PluginState {
    'pending-board': {
      items: Shaped<Item[]>
      tab: Tab
      /** session.start で決めた表示言語 */
      locale: Locale | undefined
    }
  }
}
