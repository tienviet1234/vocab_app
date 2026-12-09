import { useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner, PageError } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { useSubmit } from '@/lib/useSubmit'
import { groupService, type WordGroup } from '@/lib/groupService'
import { vocabService } from '@/lib/vocabService'
import { shortDayLabel } from '@/business/lessonDays'
import { pickerDays, toggleDay } from '@/business/wordGroups'
import { GROUP_EMOJIS, GROUP_LIMITS, groupNameProblem, type GroupEmoji } from '../../../server/src/utils/groupRules'
import { POS_CODES, POS_INFO, type PosCode } from '../../../server/src/utils/dictionaryRules'
import { GroupWords } from './GroupWords'

/** /app/classes/:id/groups — a student's own word groups (any lesson day). Not graded. */
export function GroupsPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const groups = useQuery({ queryKey: ['word-groups', id], queryFn: () => groupService.list(id) })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const list = groups.data ?? []
  const selected = list.find((g) => g.id === selectedId) ?? list[0]
  /** Put a group the server returned into the cached list (no refetch flash). */
  const putGroup = (g: WordGroup) => qc.setQueryData<WordGroup[]>(['word-groups', id], (old) => {
    const rest = (old ?? []).filter((x) => x.id !== g.id)
    return (old ?? []).some((x) => x.id === g.id) ? (old ?? []).map((x) => (x.id === g.id ? g : x)) : [...rest, g]
  })

  if (groups.isLoading) return <Spinner />
  if (groups.isError) return <PageError>{errorMessage(groups.error, 'Không mở được nhóm từ.')}</PageError>

  return (
    <div className="space-y-5">
      <div>
        <Link to={`/app/classes/${id}`} className="text-sm font-bold" style={{ color: C.muted }}>← Về lớp</Link>
        <h1 className="text-3xl font-black" style={{ color: C.ink }}>📂 Nhóm từ của em</h1>
        <p className="font-semibold" style={{ color: C.muted }}>Em tự xếp từ của mọi buổi vào nhóm em thích (con vật, đồ ăn, từ khó…) rồi học riêng từng nhóm.</p>
      </div>

      {list.length > 0 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Nhóm từ">
          {list.map((g) => (
            <button key={g.id} type="button" role="tab" aria-selected={selected?.id === g.id} onClick={() => setSelectedId(g.id)}
              className="rounded-2xl px-3 py-2 font-extrabold"
              style={{ background: selected?.id === g.id ? C.brandSoft : C.white, color: selected?.id === g.id ? C.brand : C.ink, border: `2px solid ${selected?.id === g.id ? C.brand : C.line}` }}>
              {g.emoji} {g.name} <span className="text-sm" style={{ color: C.muted }}>({g.words.length})</span>
            </button>
          ))}
        </div>
      )}

      {selected && <GroupCard key={selected.id} classId={id} group={selected} onChanged={putGroup}
        onDeleted={() => { qc.setQueryData<WordGroup[]>(['word-groups', id], (old) => (old ?? []).filter((x) => x.id !== selected.id)); setSelectedId(null) }} />}

      {list.length < GROUP_LIMITS.perStudent
        ? <NewGroup classId={id} existing={list.map((g) => g.name)} onCreated={(g) => { putGroup(g); setSelectedId(g.id) }} first={!list.length} />
        : <Alert kind="info">Em đã có {GROUP_LIMITS.perStudent} nhóm — xóa bớt nhóm cũ để tạo nhóm mới.</Alert>}
    </div>
  )
}

function EmojiPicker({ value, onChange, label }: { value: GroupEmoji; onChange: (e: GroupEmoji) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={label}>
      {GROUP_EMOJIS.map((e) => (
        <button key={e} type="button" role="radio" aria-checked={value === e} aria-label={e} onClick={() => onChange(e)}
          className="h-10 w-10 rounded-xl text-xl" style={{ background: value === e ? C.brandSoft : C.white, border: `2px solid ${value === e ? C.brand : C.line}` }}>
          {e}
        </button>
      ))}
    </div>
  )
}

function NewGroup({ classId, existing, onCreated, first }: { classId: string; existing: string[]; onCreated: (g: WordGroup) => void; first: boolean }) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState<GroupEmoji>('📂')
  const { run, busy, error, setError } = useSubmit()
  // Same check as the server, while typing: a name already used is said at once, and goes away when changed.
  const problem = name.trim() ? groupNameProblem(name, existing) : null
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || problem) return
    void run(async () => {
      const g = await groupService.create(classId, name, emoji)
      setName('')
      setEmoji('📂')
      onCreated(g)
    })
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-xl font-black" style={{ color: C.ink }}>{first ? '✨ Tạo nhóm đầu tiên của em' : '➕ Tạo nhóm mới'}</h2>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Tên nhóm" placeholder="VD: Con vật, Đồ ăn, Từ khó" value={name} onChange={(e) => { setName(e.target.value); setError(null) }} maxLength={GROUP_LIMITS.name}
          hint={existing.length ? `Em đã có: ${existing.join(', ')}` : undefined} />
        <EmojiPicker value={emoji} onChange={setEmoji} label="Biểu tượng của nhóm" />
        {(problem || error) && <Alert>{problem ?? error}</Alert>}
        <Btn type="submit" disabled={busy || !name.trim() || !!problem}>{busy ? 'Đang tạo...' : 'Tạo nhóm'}</Btn>
      </form>
    </Card>
  )
}

function GroupCard({ classId, group, onChanged, onDeleted }: { classId: string; group: WordGroup; onChanged: (g: WordGroup) => void; onDeleted: () => void }) {
  const { run, busy, error, setError } = useSubmit()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(group.name)
  const [emoji, setEmoji] = useState<GroupEmoji>(group.emoji)
  const [adding, setAdding] = useState(false)

  const save = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => { onChanged(await groupService.update(group.id, { name, emoji })); setEditing(false) })
  }
  const remove = () => {
    if (!window.confirm(`Xóa nhóm "${group.name}"? Các từ vẫn còn trong sổ / danh sách của cô, chỉ mất nhóm này.`)) return
    void run(async () => { await groupService.remove(group.id); onDeleted() })
  }

  return (
    <Card className="space-y-3">
      {editing ? (
        <form onSubmit={save} className="space-y-3">
          <Field label="Tên nhóm" value={name} onChange={(e) => { setName(e.target.value); setError(null) }} maxLength={GROUP_LIMITS.name} autoFocus />
          <EmojiPicker value={emoji} onChange={setEmoji} label="Biểu tượng của nhóm" />
          <div className="flex gap-2">
            <Btn type="submit" size="sm" disabled={busy || !name.trim()}>{busy ? 'Đang lưu...' : 'Lưu'}</Btn>
            <Btn kind="ghost" size="sm" onClick={() => { setEditing(false); setName(group.name); setEmoji(group.emoji) }}>Hủy</Btn>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-black" style={{ color: C.ink }}>{group.emoji} {group.name} <span className="text-base" style={{ color: C.muted }}>({group.words.length} từ)</span></h2>
          <div className="flex flex-wrap gap-2">
            {group.words.length > 0 && <Link to={`/app/classes/${classId}/study?group=${group.id}`}><Btn size="sm">▶ Học nhóm này</Btn></Link>}
            <Btn kind="ghost" size="sm" onClick={() => setEditing(true)}>Đổi tên</Btn>
            <Btn kind="danger" size="sm" onClick={remove} disabled={busy}>Xóa nhóm</Btn>
          </div>
        </div>
      )}
      {error && <Alert>{error}</Alert>}
      <GroupWords words={group.words} busy={busy} emptyText="Nhóm chưa có từ nào. Bấm “Thêm từ vào nhóm” bên dưới."
        onRemove={(w) => void run(async () => onChanged(await groupService.removeWord(group.id, w.id)))} />
      {adding
        ? <WordPicker classId={classId} group={group} onDone={(g) => { if (g) onChanged(g); setAdding(false) }} />
        : <Btn kind="soft" onClick={() => setAdding(true)} disabled={group.words.length >= GROUP_LIMITS.words}>➕ Thêm từ vào nhóm</Btn>}
    </Card>
  )
}

function WordPicker({ classId, group, onDone }: { classId: string; group: WordGroup; onDone: (g?: WordGroup) => void }) {
  const all = useQuery({ queryKey: ['vocab-all', classId], queryFn: () => vocabService.allDays(classId), staleTime: 30_000 })
  const [search, setSearch] = useState('')
  const [pos, setPos] = useState<PosCode | ''>('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const { run, busy, error } = useSubmit()
  const inGroup = useMemo(() => new Set(group.words.map((w) => w.id)), [group.words])
  const days = useMemo(() => pickerDays(all.data ?? [], inGroup, search, pos), [all.data, inGroup, search, pos])
  const room = GROUP_LIMITS.words - group.words.length

  const add = () => void run(async () => {
    const r = await groupService.addWords(group.id, [...picked])
    onDone(r.group)
  })

  return (
    <div className="space-y-3 rounded-2xl p-3" style={{ border: `2px solid ${C.brand}`, background: C.bg }}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1"><Field label="Tìm từ" placeholder="gõ từ tiếng Anh hoặc nghĩa" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus /></div>
        <label className="space-y-1.5">
          <span className="block text-sm font-bold" style={{ color: C.ink }}>Loại từ</span>
          <select value={pos} onChange={(e) => setPos(e.target.value as PosCode | '')} className="rounded-2xl px-3 py-3 font-semibold" style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}>
            <option value="">Tất cả</option>
            {POS_CODES.map((p) => <option key={p} value={p}>{POS_INFO[p].label} ({POS_INFO[p].abbr})</option>)}
          </select>
        </label>
      </div>
      {all.isLoading ? <Spinner /> : all.isError ? <Alert>{errorMessage(all.error)}</Alert> : !days.length ? (
        <p className="text-sm" style={{ color: C.muted }}>{search || pos ? 'Không có từ nào khớp.' : 'Mọi từ của em đã ở trong nhóm này rồi.'}</p>
      ) : (
        <div className="max-h-96 space-y-3 overflow-auto">
          {days.map((d) => {
            const allTicked = d.words.every((w) => picked.has(w.id))
            return (
              <section key={d.date}>
                <div className="flex items-center justify-between">
                  <span className="font-extrabold" style={{ color: C.brand }}>{shortDayLabel(d.date)}</span>
                  <button type="button" className="text-xs font-bold underline" style={{ color: C.brand }} onClick={() => setPicked((s) => toggleDay(s, d.words.map((w) => w.id)))}>
                    {allTicked ? 'Bỏ chọn ngày này' : `Chọn cả ngày (${d.words.length})`}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {d.words.map((w) => {
                    const on = picked.has(w.id)
                    return (
                      <button key={w.id} type="button" aria-pressed={on} onClick={() => setPicked((s) => { const n = new Set(s); if (on) n.delete(w.id); else n.add(w.id); return n })}
                        className="rounded-xl px-3 py-2 text-left text-sm font-bold"
                        style={{ background: on ? C.brandSoft : C.white, color: on ? C.brand : C.ink, border: `2px solid ${on ? C.brand : C.line}` }}>
                        {on ? '✓ ' : ''}{w.word}{w.meaning ? <span className="font-semibold" style={{ color: C.muted }}> · {w.meaning}</span> : null}
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}
      {picked.size > room && <Alert>Nhóm chỉ còn chỗ cho {room} từ nữa (tối đa {GROUP_LIMITS.words}).</Alert>}
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Btn onClick={add} disabled={busy || !picked.size || picked.size > room}>{busy ? 'Đang thêm...' : `Thêm ${picked.size} từ vào nhóm`}</Btn>
        <Btn kind="ghost" onClick={() => onDone()}>Đóng</Btn>
      </div>
    </div>
  )
}
