import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, PageError, Spinner } from '@/components/ui'
import { QrCode } from '@/components/QrCode'
import { BOARD, C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { testService, type RoomBoard } from '@/lib/testService'
import { useSubmit } from '@/lib/useSubmit'
import { boardVars } from '@/features/points/boardParts'
import { useNow } from '@/features/homework/useNow'
import { countdownText, isHurry, msLeftOf, roomCounts, startRoomText } from '@/business/testView'
import { ROOM_CODE_MS, roomCodeText, roomUrl } from '../../../server/src/utils/roomRules'

/**
 * Teacher › "📺 Chiếu mã": projected for the whole class. Waiting: a big code + who is in.
 * Running: the clock + who has handed in. Never on the board: scores, who left the screen,
 * "Nên hỏi lại" — those are for the teacher's own screen (tab "⏱️ Kiểm tra").
 */
export function RoomBoardPage() {
  const { id = '', testId = '' } = useParams()
  const navigate = useNavigate()
  const q = useQuery({ queryKey: ['test-room', testId], queryFn: () => testService.room(testId), refetchInterval: (x) => (x.state.data?.state === 'closed' ? false : 2500) })
  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    navigate(`/app/classes/${id}?tab=tests`)
  }
  if (q.isLoading) return <Spinner label="Đang mở phòng kiểm tra..." />
  if (!q.data) return <PageError>{errorMessage(q.error, 'Không mở được phòng kiểm tra.')}</PageError>
  return <Board b={q.data} receivedAt={q.dataUpdatedAt} offline={q.isError || q.failureCount > 0} onExit={exit} />
}

function Board({ b, receivedAt, offline, onExit }: { b: RoomBoard; receivedAt: number; offline: boolean; onExit: () => void }) {
  const qc = useQueryClient()
  const now = useNow(500)
  const [sure, setSure] = useState(false)
  const [showMissing, setShowMissing] = useState(false)
  const { run, busy, error } = useSubmit()
  const refresh = () => qc.invalidateQueries({ queryKey: ['test-room', b.test.id] })
  const n = roomCounts(b.students)
  const msLeft = msLeftOf(b.test.closesAt, b.serverNow, receivedAt, now)
  const start = () => void run(async () => { await testService.roomStart(b.test.id); setSure(false); await refresh() })
  const letIn = (studentId: string) => void run(async () => { await testService.letIn(b.test.id, studentId); await refresh() })
  const white = { background: 'transparent', color: C.white, borderColor: BOARD.line }
  const gold = { background: BOARD.gold, color: BOARD.fieldDeep, borderColor: BOARD.gold, ['--btn-edge' as string]: BOARD.goldDeep }

  return (
    <div className="board fixed inset-0 z-50 flex flex-col gap-[2vh] overflow-auto px-[2.4vw] py-[2.4vh]" style={{ background: BOARD.field, ...boardVars }} data-testid="room-board">
      <header className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h1 className="truncate font-black tracking-tight" style={{ color: C.white, fontSize: '4.6vh', lineHeight: 1.1 }}>📺 {b.test.title}</h1>
          <p className="font-bold" style={{ color: BOARD.soft, fontSize: '2.4vh' }}>{b.className} · {b.test.questionCount} câu · {b.test.minutes} phút</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Btn kind="ghost" style={white} onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}>⛶ Toàn màn hình</Btn>
          <Btn kind="ghost" style={white} onClick={onExit}>✕ Thoát</Btn>
        </div>
      </header>

      {error && <Alert>{error}</Alert>}
      {offline && <Alert kind="info">Mất kết nối, đang thử lại. Mã trên bảng có thể đã cũ.</Alert>}

      <div className="flex min-h-0 flex-1 flex-col gap-[3vw] lg:flex-row">
        {b.code && <CodePanel b={b} receivedAt={receivedAt} now={now} small={b.state === 'running'} />}

        <section className="flex min-w-0 flex-1 flex-col gap-[2vh]">
          {b.state === 'waiting' ? (
            <p className="font-black" style={{ color: C.white, fontSize: '5vh', lineHeight: 1.1 }} data-testid="room-joined">{n.joined.length}/{n.all} em đã vào</p>
          ) : (
            <div className="flex flex-wrap items-end gap-x-[3vw]">
              <p className="font-black tabular-nums" role="timer" style={{ color: b.state === 'running' && isHurry(msLeft) ? C.coral : BOARD.gold, fontSize: '14vh', lineHeight: 1 }} data-testid="room-clock">
                {b.state === 'closed' ? 'Hết giờ' : countdownText(msLeft)}
              </p>
              <p className="font-black" style={{ color: C.white, fontSize: '4vh' }} data-testid="room-done">{n.done}/{n.joined.length} em đã nộp</p>
            </div>
          )}

          <ul className="flex flex-wrap content-start gap-[1.2vh]" aria-label="Các em đã vào" data-testid="room-names">
            {n.joined.map((s) => {
              const done = s.live.state === 'done'
              return (
                <li key={s.id} className="sticker-stamp rounded-[1.4vh] px-[1.8vh] py-[0.9vh] font-extrabold" style={{ background: done ? BOARD.sticker : C.white, color: done ? BOARD.stickerInk : C.ink, fontSize: '2.8vh', ['--tilt' as string]: '0deg' }}>
                  {done ? '✓ ' : ''}{s.name}
                </li>
              )
            })}
          </ul>

          {b.state === 'closed' ? (
            <div className="mt-auto space-y-[1.5vh]">
              <p className="font-bold" style={{ color: BOARD.soft, fontSize: '2.6vh' }}>{b.test.roomStartedAt ? 'Các em xem lại từng câu trên máy của mình.' : 'Phòng đã đóng mà chưa bắt đầu. Cô tạo bài mới nhé.'}</p>
              <Btn size="lg" style={gold} onClick={onExit}>📊 Xem kết quả</Btn>
            </div>
          ) : (
            <div className="mt-auto flex flex-col items-start gap-[1.5vh]">
              {/* Names of who is missing stay hidden until asked: this is on the wall. */}
              {n.missing.length > 0 && (
                <Btn kind="ghost" style={white} aria-expanded={showMissing} onClick={() => setShowMissing((x) => !x)}>{showMissing ? '▲ Ẩn' : `Xem ${n.missing.length} em chưa vào`}</Btn>
              )}
              {showMissing && (
                <ul className="flex flex-wrap gap-2" data-testid="room-missing">
                  {n.missing.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 rounded-2xl py-1.5 pr-1.5 pl-4 font-extrabold" style={{ background: BOARD.fieldDeep, color: C.white, border: `2px solid ${BOARD.line}` }}>
                      {s.name}
                      <Btn size="sm" kind="soft" disabled={busy} onClick={() => letIn(s.id)} aria-label={`Cho ${s.name} vào phòng`}>Cho vào</Btn>
                    </li>
                  ))}
                </ul>
              )}
              {b.state === 'waiting' && (sure ? (
                <div className="flex w-full flex-wrap items-center gap-3 rounded-3xl p-4" style={{ background: BOARD.fieldDeep }} role="alertdialog" aria-label="Bắt đầu kiểm tra">
                  <p className="min-w-0 flex-1 text-lg font-extrabold" style={{ color: C.white }}>{startRoomText(n.joined.length, n.missing.length)}</p>
                  <Btn size="lg" style={gold} disabled={busy} onClick={start}>Bắt đầu luôn</Btn>
                  <Btn size="lg" kind="ghost" style={white} disabled={busy} onClick={() => setSure(false)}>Đợi thêm</Btn>
                </div>
              ) : (
                <Btn size="lg" style={{ ...gold, fontSize: '3.4vh', padding: '1.8vh 4vh' }} disabled={n.joined.length === 0} onClick={() => setSure(true)}>
                  {n.joined.length ? '▶ Bắt đầu' : 'Đợi các em vào...'}
                </Btn>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

/** The QR + the same digits to type, and how long they still live. */
function CodePanel({ b, receivedAt, now, small }: { b: RoomBoard; receivedAt: number; now: number; small: boolean }) {
  const left = Math.max(0, b.codeMsLeft - Math.max(0, now - receivedAt))
  const size = small ? '26vh' : '52vh'
  return (
    <section className="flex shrink-0 flex-col items-center gap-[1.6vh] self-center rounded-[3vh] p-[2.4vh] lg:self-start" style={{ background: C.white }} aria-label="Mã vào phòng">
      <div style={{ width: size, height: size }} className="[&>svg]:h-full [&>svg]:w-full"><QrCode value={roomUrl(window.location.origin, b.code!)} label="Mã vào phòng kiểm tra" testId="room-qr" /></div>
      <p className="font-black tabular-nums tracking-[0.12em]" style={{ color: C.brand, fontSize: small ? '4.4vh' : '8vh', lineHeight: 1 }} data-testid="room-code">{roomCodeText(b.code!)}</p>
      <div className="h-[1vh] w-full overflow-hidden rounded-full" style={{ background: C.brandSoft }} aria-hidden="true">
        <div className="h-full rounded-full" style={{ width: `${(left / ROOM_CODE_MS) * 100}%`, background: C.brand, transition: 'width 500ms linear' }} />
      </div>
      <p className="text-center font-bold" style={{ color: C.ink, fontSize: '2vh' }}>
        {small ? 'Vào muộn: quét mã này' : <>Không có app quét? Mở <b>{window.location.host}/thi</b><br />trang đó có sẵn máy quét, hoặc gõ 6 số</>}
      </p>
    </section>
  )
}
