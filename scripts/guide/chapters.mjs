// What the guide video says and does. One chapter = one feature. Every step is [narration, action]:
// the line is read aloud + shown as the caption while the action runs on the filmed page.
// role: t = teacher's computer, s = the child's phone, p = a parent's phone. `start(p)` runs off camera.
import { answerCurrent } from '../e2e/helpers.mjs'

const wait = (p, ms) => p.waitForTimeout(ms)
const NEW_WORDS = { car: 'xe ô tô', bus: 'xe buýt', train: 'tàu hỏa', plane: 'máy bay', walk: 'đi bộ', slow: 'chậm' }

export function makeChapters({ g, BASE, act, api, shared }) {
  const { click, type, show, scrollBy, top, point, jump } = act
  const classUrl = `${BASE}/app/classes/${g.classId}`
  const tab = (p, name) => p.getByRole('tab', { name }).first()
  const openTab = async (p, name) => {
    await p.goto(classUrl)
    await tab(p, name).click()
    await wait(p, 900)
  }
  const WORDS = { ...Object.fromEntries(g.words.map((w) => [w.word, w.meaning])), ...g.notebook, ...NEW_WORDS }
  const WORD_OF = Object.fromEntries(Object.entries(WORDS).map(([w, m]) => [m, w]))
  const POS = Object.fromEntries(g.words.map((w) => [w.word, w.pos]))
  const POS_LABEL = { noun: 'Danh từ (n)', verb: 'Động từ (v)', adjective: 'Tính từ (adj)' }
  const last = g.lessonDays[7]
  const dm = (d) => new RegExp(`${d.slice(8)}/${d.slice(5, 7)}`)
  const pictures = async () =>
    Object.fromEntries((await api('GET', `/vocab-words?classId=${g.classId}`, g.teacherToken)).filter((w) => w.emoji).map((w) => [w.emoji, w.word]))

  /** Answer up to `n` questions at a pace one can follow. */
  const answer = async (p, n, { wrongAt = -1, pause = 900 } = {}) => {
    const pics = await pictures()
    for (let i = 0; i < n; i++) {
      if (await p.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) return
      await wait(p, pause)
      await answerCurrent(p, i !== wrongAt, WORDS, pics)
      await wait(p, pause + 300)
      await p.getByRole('button', { name: 'Tiếp →' }).click()
    }
  }

  return [
    {
      id: '01', role: 't', who: 'Cô giáo', title: 'Trang chủ và lớp học', login: false,
      start: async (p) => {
        await p.goto(`${BASE}/login`)
        await wait(p, 600)
      },
      steps: [
        ['Cô đăng nhập bằng email và mật khẩu của mình.', async (p) => {
          await type(p, p.getByLabel('Tên đăng nhập hoặc email'), g.email)
          await type(p, p.getByLabel('Mật khẩu'), g.password)
          await click(p, p.getByRole('button', { name: 'Đăng nhập' }))
          await p.waitForURL(/\/app/)
        }],
        ['Trang chủ là danh sách các lớp. Mỗi lớp có một mã riêng để phụ huynh đăng ký cho con.', async (p) => {
          await wait(p, 1200)
          await point(p, p.getByText(g.joinCode).first())
        }],
        ['Các nhãn màu cho cô biết ngay việc cần làm: em cần nhắc bài tập, bài em tự nộp chưa xem, và em đang tụt so với tuần trước.', async (p) => {
          for (const x of [/cần nhắc bài tập/, /tự nộp chưa xem/, /đang tụt/]) {
            await point(p, p.getByText(x).first())
            await wait(p, 1500)
          }
        }],
        ['Muốn mở lớp mới, cô bấm Tạo lớp mới, đặt tên lớp là xong.', async (p) => {
          await click(p, p.getByRole('button', { name: '+ Tạo lớp mới' }).first())
          await type(p, p.getByLabel('Tên lớp'), 'Tiếng Anh 1C')
          await wait(p, 500)
          await click(p, p.getByRole('button', { name: 'Tạo lớp', exact: true }))
          await wait(p, 1500)
        }],
      ],
    },
    {
      id: '02', role: 't', who: 'Cô giáo', title: 'Nhập từ vựng của buổi học',
      start: (p) => p.goto(classUrl),
      steps: [
        ['Từ vựng được xếp theo từng buổi học. Cô bấm vào ngày để xem lại buổi cũ.', async (p) => {
          await wait(p, 800)
          await click(p, p.getByRole('tab', { name: dm(last) }))
          await wait(p, 900)
          await scrollBy(p, 260)
        }],
        ['Buổi hôm nay chưa có từ. Cô chọn Dán nhiều từ, rồi dán danh sách chép từ Excel, Word hoặc Zalo.', async (p) => {
          await top(p)
          await click(p, p.getByRole('tab', { name: /Hôm nay/ }))
          await wait(p, 700)
          await click(p, p.getByRole('tab', { name: '📋 Dán nhiều từ' }).first())
          await p.locator('textarea').first().pressSequentially(Object.entries(NEW_WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'), { delay: 22 })
        }],
        ['App đọc từng dòng và tự điền phiên âm Anh, Mỹ cùng loại từ. Cô kiểm tra lại rồi bấm Lưu.', async (p) => {
          const save = p.getByRole('button', { name: `Lưu ${Object.keys(NEW_WORDS).length} từ` })
          await show(p, save)
          await wait(p, 2500)
          await click(p, save)
          await wait(p, 1500)
        }],
        ['Bấm Gắn emoji gợi ý là mỗi từ có thêm một hình, giúp các em nhớ nhanh hơn.', async (p) => {
          const b = p.getByRole('button', { name: /Gắn emoji gợi ý/ }).first()
          await b.waitFor({ timeout: 10_000 })
          await click(p, b)
          await wait(p, 1800)
          await top(p)
        }],
        ['Từ nào cần chỉnh thì cô bấm Sửa. Cô cũng có thể tải file Excel lên, hoặc ghi thêm từ vào sổ riêng của từng em.', async (p) => {
          await scrollBy(p, 420)
          await wait(p, 1500)
          await scrollBy(p, 500)
        }],
      ],
    },
    {
      id: '03', role: 't', who: 'Cô giáo', title: 'Học sinh, mã lớp và thẻ đăng nhập',
      start: (p) => openTab(p, /Học sinh & mã lớp/),
      steps: [
        ['Đây là mã lớp và mã QR. Cô gửi vào nhóm phụ huynh, phụ huynh quét là đăng ký được cho con.', async (p) => {
          await point(p, p.getByTestId('join-code'))
          await wait(p, 1500)
          await point(p, p.getByRole('button', { name: 'Chép link vào lớp' }))
        }],
        ['Cô có thể phóng to mã QR để chiếu lên màn hình, hoặc in ra dán ở lớp.', async (p) => {
          await click(p, p.getByRole('button', { name: '🔍 Phóng to / in mã QR' }))
          await wait(p, 2800)
          await click(p, p.getByRole('button', { name: 'Đóng', exact: true }).last())
        }],
        ['Bên dưới là danh sách học sinh. Em nào mất thẻ, cô bấm Cấp thẻ mới, thẻ cũ sẽ hết dùng được.', async (p) => {
          await show(p, p.getByRole('heading', { name: /^Học sinh \(/ }))
          await wait(p, 1200)
          await click(p, p.getByRole('button', { name: 'Cấp thẻ mới' }).nth(3))
          await wait(p, 2500)
        }],
        ['Em chỉ cần quét thẻ và chọn đúng con vật bí mật là vào học, không phải nhớ mật khẩu.', async (p) => {
          await wait(p, 2500)
          await click(p, p.getByRole('button', { name: 'Đóng', exact: true }).last())
        }],
        ['Em quên con vật bí mật hoặc quên mật khẩu, cô đặt lại ngay tại đây.', async (p) => {
          await point(p, p.getByRole('button', { name: 'Đặt con vật' }).nth(1))
          await wait(p, 1400)
          await point(p, p.getByRole('button', { name: 'Đặt lại mật khẩu' }).nth(1))
        }],
      ],
    },
    {
      id: '04', role: 't', who: 'Cô giáo', title: 'Giao bài tập',
      start: async (p) => {
        await openTab(p, '📝 Bài tập')
        await p.getByRole('tab', { name: /Hôm nay/ }).click()
        await wait(p, 900)
        await jump(p, p.getByRole('heading', { name: /Giao bài cho buổi này/ }))
      },
      steps: [
        ['Có sáu loại bài tập. Bốn loại app tự ghi nhận khi em làm xong. Hai loại còn lại là chụp vở và viết câu thì cô chấm.', async (p) => {
          for (let i = 0; i < 6; i++) {
            await point(p, p.getByTestId('kind-tiles').getByRole('button').nth(i))
            await wait(p, 900)
          }
        }],
        ['Cô bấm vào loại bài để bỏ vào giỏ. Có thể giao nhiều bài cùng một lúc.', async (p) => {
          for (const n of [/Học hết từ của buổi/, /Nghe & gõ từ của buổi/, /Viết câu trong app/]) {
            await click(p, p.getByTestId('kind-tiles').getByRole('button', { name: n }))
            await wait(p, 500)
          }
        }],
        ['Bài viết câu thì cô ghi thêm đề bài.', async (p) => {
          await type(p, p.getByLabel('Đề bài').last(), 'Đặt 2 câu với từ chỉ phương tiện đi lại.')
        }],
        ['Cô có thể gộp tất cả thành một bài nhiều phần, các em làm đủ mọi phần mới tính là xong.', async (p) => {
          const c = p.getByTestId('set-choice')
          await click(p, c.getByRole('checkbox').or(c.getByRole('radio', { name: /nhiều phần|Gộp/ })).or(c.getByRole('button', { name: /nhiều phần|Gộp/ })).first())
          await wait(p, 900)
        }],
        ['Chọn hạn nộp rồi bấm Giao. Em xong đúng hạn được thưởng hai mươi sao.', async (p) => {
          await point(p, p.getByLabel('Hạn nộp').first())
          await wait(p, 1200)
          await click(p, p.getByRole('button', { name: /Giao 1 bài/ }))
          await wait(p, 1600)
        }],
        ['Bảng Kết quả cả lớp cho thấy em nào đã xong, em nào chưa. Bảng này chiếu lên TV được.', async (p) => {
          await show(p, p.getByRole('heading', { name: '📋 Kết quả cả lớp' }))
          await wait(p, 2500)
        }],
      ],
    },
    {
      id: '05', role: 't', who: 'Cô giáo', title: 'Chấm bài và nhắc em chưa làm',
      start: (p) => openTab(p, '📝 Bài tập'),
      steps: [
        ['Đầu thẻ Bài tập là danh sách em cần nhắc: bài đã hết hạn mà chưa làm, hoặc nộp muộn từ hai lần.', async (p) => {
          await wait(p, 2500)
          await point(p, p.getByTestId('homework-followups').getByRole('button').first())
        }],
        ['Cô chọn buổi có bài nộp, rồi bấm Chấm bài.', async (p) => {
          await click(p, p.getByRole('tab', { name: dm(last) }))
          await wait(p, 800)
          await click(p, p.getByRole('button', { name: /✍️ Chấm \d+ bài/ }).first())
          await p.getByTestId('submission').first().waitFor()
        }],
        ['Ảnh vở của em hiện ngay ở đây. Cô bấm chọn điểm, viết lời nhận xét, rồi bấm Lưu điểm.', async (p) => {
          const s = p.getByTestId('submission').first()
          await show(p, s)
          await wait(p, 1800)
          await click(p, s.getByRole('button', { name: '9', exact: true }))
          await type(p, s.getByLabel('Lời nhận xét cho em'), 'Chữ rất sạch, làm đúng hết. Cô khen con!')
          await click(p, s.getByRole('button', { name: 'Lưu điểm' }))
          await wait(p, 1400)
        }],
        ['Em thấy điểm và lời nhận xét trong app ngay. Nếu cô đổi điểm, điểm cũ vẫn được giữ lại trong hồ sơ.', async (p) => {
          const s = p.getByTestId('submission').nth(1)
          await show(p, s)
          await wait(p, 1000)
          await click(p, s.getByRole('button', { name: '8', exact: true }))
          await click(p, s.getByRole('button', { name: 'Lưu điểm' }))
          await wait(p, 1200)
        }],
      ],
    },
    {
      id: '06', role: 't', who: 'Cô giáo', title: 'Bài kiểm tra có tính giờ',
      start: (p) => openTab(p, '⏱️ Kiểm tra'),
      steps: [
        ['Cô đặt tên bài và chọn lấy từ của những buổi nào.', async (p) => {
          const f = p.getByTestId('new-test')
          await type(p, f.getByLabel('Tên bài'), 'Kiểm tra từ tuần 3')
          await click(p, f.getByRole('button', { name: /· 8 từ/ }).nth(0))
          await click(p, f.getByRole('button', { name: /· 8 từ/ }).nth(1))
        }],
        ['Chọn số câu, số phút và kiểu câu hỏi. Bài có thể làm ngay trong giờ học, hoặc làm ở nhà.', async (p) => {
          const f = p.getByTestId('new-test')
          await point(p, f.getByLabel('Số câu'))
          await f.getByLabel('Số câu').fill('12')
          await wait(p, 700)
          await point(p, f.getByLabel('Thời gian làm bài (phút)'))
          await f.getByLabel('Thời gian làm bài (phút)').fill('8')
          await wait(p, 700)
          await click(p, f.getByRole('button', { name: /Làm ở nhà/ }))
          await wait(p, 900)
          await click(p, f.getByRole('button', { name: '⏱️ Tạo bài kiểm tra' }))
          await wait(p, 1200)
        }],
        ['App tự soạn đề riêng cho từng em, tính giờ và chấm trên thang mười. Mỗi em làm một lần.', async (p) => {
          await show(p, p.getByRole('heading', { name: /Bài kiểm tra của lớp/ }))
          await wait(p, 2500)
        }],
        ['Bấm Xem kết quả để thấy điểm cả lớp.', async (p) => {
          const row = p.getByTestId('test-row').filter({ hasText: 'Kiểm tra giữa khóa' })
          await show(p, row)
          await click(p, row.getByRole('button', { name: /Xem kết quả/ }))
          await p.getByTestId('test-results-table').waitFor()
          await show(p, p.getByTestId('test-results'))
          await wait(p, 1500)
        }],
        ['Mở từng em để xem em trả lời gì ở mỗi câu. Cô cũng tải được kết quả ra Excel.', async (p) => {
          await click(p, p.getByTestId('test-results').getByRole('button', { name: '▼ Từng câu' }).first())
          await wait(p, 900)
          await show(p, p.getByTestId('test-answers').first())
          await wait(p, 2500)
        }],
      ],
    },
    {
      id: '07', role: 't', who: 'Cô giáo', title: 'Theo dõi lớp và kiểm tra mỗi tuần',
      start: (p) => openTab(p, '📊 Theo dõi'),
      steps: [
        ['Mỗi sáng thứ Hai, app tự so số liệu của từng em với tuần trước, rồi báo cho cô em nào đang tụt và vì sao.', async (p) => {
          const rows = p.getByTestId('weekly-slipping-row')
          await rows.first().waitFor()
          for (let i = 0; i < Math.min(3, await rows.count()); i++) {
            await wait(p, 900)
            await point(p, rows.nth(i))
          }
        }],
        ['Cô xem được số liệu cả lớp của tuần đó. Phần này chỉ cô thấy, các em không thấy.', async (p) => {
          await click(p, p.getByRole('button', { name: /Xem số liệu cả lớp/ }))
          await wait(p, 800)
          await show(p, p.getByTestId('weekly-table'))
          await wait(p, 2200)
        }],
        ['Bảng học theo ngày: ô xanh là em đã trả lời đúng hết từ của buổi, ô vàng là đang làm, ô trống là chưa học.', async (p) => {
          await show(p, p.getByRole('heading', { name: 'Bảng học theo ngày học' }))
          await wait(p, 3000)
        }],
        ['Cuối trang là những từ cả lớp hay sai, để cô ôn lại ở buổi sau.', async (p) => {
          await show(p, p.getByTestId('hard-words'))
          await wait(p, 2500)
        }],
      ],
    },
    {
      id: '08', role: 't', who: 'Cô giáo', title: 'Hồ sơ học tập của từng em',
      start: (p) => openTab(p, /Hồ sơ & nhật ký/),
      steps: [
        ['Cô chọn một em để mở hồ sơ học tập.', async (p) => {
          await click(p, p.getByTestId('record-students').getByRole('link', { name: /Trần Mai Chi/ }))
          await p.getByTestId('student-record').waitFor()
          await wait(p, 800)
        }],
        ['Hồ sơ cho biết em học bao nhiêu ngày, bao nhiêu phút, và hay học vào giờ nào.', async (p) => {
          await wait(p, 1500)
          await show(p, p.getByRole('heading', { name: '⏱️ Thời gian học mỗi ngày' }))
          await wait(p, 2500)
        }],
        ['Mở một buổi học là thấy từng câu: hỏi từ gì, em trả lời gì, đúng hay sai, lúc mấy giờ.', async (p) => {
          const s = p.getByTestId('record-session').first()
          await show(p, s)
          await click(p, s.getByRole('button', { name: '▼ Xem từng câu' }))
          await wait(p, 3000)
        }],
        ['Bên dưới là bài tập, bài kiểm tra và điểm cô đã chấm.', async (p) => {
          await show(p, p.getByTestId('record-homework'))
          await wait(p, 2500)
        }],
        ['Mọi dữ liệu được giữ một trăm tám mươi ngày, không ai sửa hay xóa được. Cô tải ra Excel hoặc in khi cần.', async (p) => {
          await top(p)
          await wait(p, 900)
          await click(p, p.getByRole('button', { name: /Tải Excel/ }))
          await wait(p, 1800)
        }],
      ],
    },
    {
      id: '09', role: 't', who: 'Cô giáo', title: 'Xem phần em tự học',
      start: async (p) => {
        await openTab(p, '📝 Bài tập')
        await p.getByRole('button', { name: '👀 Đã xem' }).first().waitFor()
        await jump(p, p.getByRole('heading', { name: '🌱 Em tự học' }))
      },
      steps: [
        ['Các em có thể tự nộp bài làm thêm, dù cô không giao. Bài chưa xem hiện ở khung xanh này.', async (p) => {
          await wait(p, 3000)
        }],
        ['Cô bấm Đã xem là đủ. Nếu muốn, cô cho điểm, viết lời nhắn, rồi bấm Gửi cho em.', async (p) => {
          await type(p, p.getByLabel('Điểm (nếu muốn)').first(), '10')
          await type(p, p.getByLabel('Lời nhắn cho em (nếu muốn)').first(), 'Con tự giác quá, cô rất vui!')
          await click(p, p.getByRole('button', { name: 'Gửi cho em' }).first())
          await wait(p, 1200)
        }],
        ['Cô cũng xem được các em hứa gì với bản thân, và ngày nào đã giữ lời.', async (p) => {
          await show(p, p.getByRole('heading', { name: '🌱 Em tự học' }))
          await click(p, p.getByRole('button', { name: /Xem lời hứa của/ }))
          await wait(p, 900)
          await scrollBy(p, 180)
          await wait(p, 2000)
        }],
      ],
    },
    {
      id: '10', role: 't', who: 'Cô giáo', title: 'Loại từ và nhóm từ',
      start: (p) => openTab(p, /Loại từ & nhóm/),
      steps: [
        ['Ở thẻ này, cô chọn các hộp loại từ cho bài Xếp loại từ của lớp.', async (p) => {
          await wait(p, 2500)
        }],
        ['Cô thấy em nào xếp đúng bao nhiêu, và từ nào cả lớp hay xếp nhầm.', async (p) => {
          await show(p, p.getByRole('heading', { name: /Kết quả xếp loại từ/ }))
          await wait(p, 3000)
        }],
        ['Cô cũng xem được các nhóm từ mà học sinh tự đặt.', async (p) => {
          await show(p, p.getByRole('heading', { name: /Nhóm từ học sinh tự đặt/ }))
          await wait(p, 2000)
        }],
      ],
    },
    {
      id: '11', role: 't', who: 'Cô giáo', title: 'Bảng thi đua và Sân lớp trên TV',
      start: (p) => p.goto(`${classUrl}/leaderboard`),
      steps: [
        ['Bảng thi đua xếp theo tổng số sao, kèm số sao mới trong tuần. Cô có thể ẩn bảng này với học sinh.', async (p) => {
          await wait(p, 2500)
          await scrollBy(p, 260)
        }],
        ['Bấm Chiếu lên TV để cả lớp cùng xem trong giờ học.', async (p) => {
          await top(p)
          await click(p, p.getByRole('button', { name: '📺 Chiếu lên TV' }))
          await wait(p, 3500)
        }],
        ['Sân lớp có linh vật của từng em đi lại. Em nào vừa có tin vui thì app tự viết lời khen.', async (p) => {
          await p.goto(`${classUrl}/yard?tv=1`)
          await p.getByTestId('tv-yard').waitFor()
          await wait(p, 5500)
        }],
        ['Sân lớp chỉ có tin vui, không có điểm thấp, không ai nhắn tin được ở đây.', async (p) => {
          await wait(p, 3000)
        }],
      ],
    },
    {
      id: '12', role: 't', who: 'Cô giáo', title: 'Gửi phiếu tiến độ cho phụ huynh',
      start: (p) => openTab(p, /Phụ huynh/),
      steps: [
        ['Cô chọn em, chọn khoảng thời gian và những mục muốn cho phụ huynh xem.', async (p) => {
          await click(p, p.getByTestId('report-students').getByRole('button', { name: 'Trần Mai Chi' }))
          await wait(p, 700)
          await click(p, p.getByRole('radio', { name: '2 tuần qua' }))
          await wait(p, 500)
          await click(p, p.locator('button[aria-pressed], label').filter({ hasText: 'Bài kiểm tra' }).first())
          await wait(p, 900)
        }],
        ['Phần xem trước là đúng trang phụ huynh sẽ thấy. Phiếu không có xếp hạng, không có tên bạn khác.', async (p) => {
          await wait(p, 1500)
          await scrollBy(p, 300)
          await wait(p, 1500)
        }],
        ['Cô viết thêm lời nhắn, rồi bấm Tạo phiếu.', async (p) => {
          await type(p, p.getByLabel(/Lời nhắn của cô/), 'Con học rất đều, cô khen con ạ!')
          await click(p, p.getByRole('button', { name: /🔗 Tạo (1 )?phiếu/ }))
          await p.getByTestId('made-links').waitFor()
          await wait(p, 900)
        }],
        ['Mỗi em có một link riêng, chỉ xem được, mở trong bảy ngày. Cô chép lời nhắn rồi gửi qua Zalo.', async (p) => {
          const m = p.getByTestId('made-links')
          await show(p, m)
          await click(p, m.locator('li').first().getByRole('button', { name: '📋 Chép lời nhắn gửi Zalo' }))
          await wait(p, 600)
          shared.report = ((await p.evaluate(() => navigator.clipboard.readText())).match(/\/phieu\/[A-Za-z0-9_-]+/) ?? [''])[0]
        }],
      ],
    },
    {
      id: '13', role: 'p', who: 'Phụ huynh', title: 'Xem phiếu tiến độ của con', login: false,
      start: async (p) => {
        await p.goto(BASE + shared.report)
        await p.getByTestId('report-stars').waitFor()
      },
      steps: [
        ['Phụ huynh bấm link cô gửi là xem được ngay, không cần tài khoản.', async (p) => {
          await wait(p, 2500)
        }],
        ['Phiếu có số sao, số ngày học, số từ con đã thuộc.', async (p) => {
          await scrollBy(p, 420)
          await wait(p, 2000)
        }],
        ['Tiếp theo là bài tập, điểm bài kiểm tra, và điểm cô chấm kèm lời nhận xét.', async (p) => {
          await scrollBy(p, 420)
          await wait(p, 1300)
          for (const id of ['report-tests', 'report-grades']) {
            await show(p, p.getByTestId(id))
            await wait(p, 1400)
          }
        }],
      ],
    },
    {
      id: '14', role: 'p', who: 'Phụ huynh', title: 'Đăng ký cho con và dùng thẻ đăng nhập', login: false,
      start: (p) => p.goto(`${BASE}/join?code=${g.joinCode}`),
      steps: [
        ['Phụ huynh quét mã QR của lớp, rồi điền họ tên của con.', async (p) => {
          await wait(p, 1200)
          await type(p, p.getByLabel('Họ tên của con'), 'Cao Thiên Ân')
        }],
        ['Phụ huynh và con cùng chọn một con vật bí mật. Con vật này dùng thay cho mật khẩu.', async (p) => {
          await click(p, p.getByRole('radio', { name: 'Thỏ Bông', exact: true }))
          await wait(p, 1200)
        }],
        ['Bấm Tạo thẻ cho con. App tạo một thẻ có mã QR riêng.', async (p) => {
          await click(p, p.getByRole('button', { name: 'Tạo thẻ cho con' }))
          await p.getByTestId('card-ready').waitFor()
          shared.card = await p.getByTestId('card-qr').getAttribute('data-qr-value')
          await wait(p, 2000)
        }],
        ['Phụ huynh in thẻ hoặc chụp lại màn hình. Lần sau con quét thẻ này để vào học.', async (p) => {
          await scrollBy(p, 250)
          await wait(p, 2200)
        }],
        ['Khi quét thẻ, app hỏi con vật bí mật. Chọn đúng là vào lớp.', async (p) => {
          await p.context().clearCookies()
          await p.goto('about:blank')
          await p.goto(`${BASE}/the#${shared.card.split('#')[1]}`)
          await p.getByTestId('card-login').waitFor()
          await wait(p, 1200)
          await click(p, p.getByRole('radio', { name: 'Thỏ Bông', exact: true }).or(p.getByRole('button', { name: 'Thỏ Bông', exact: true })).first())
          await p.waitForURL(/\/app/)
          await wait(p, 1500)
        }],
      ],
    },
    {
      id: '15', role: 's', who: 'Học sinh', title: 'Học từ mới của buổi',
      start: async (p) => {
        await p.goto(classUrl)
        await jump(p, p.getByRole('tab', { name: /Hôm nay/ }))
      },
      steps: [
        ['Em chọn buổi học, rồi bấm nút Học để bắt đầu.', async (p) => {
          await wait(p, 900)
          await click(p, p.getByRole('tab', { name: /Hôm nay/ }))
          await wait(p, 900)
          await click(p, p.getByRole('button', { name: /▶ Học \d+ từ/ }))
          await wait(p, 600)
        }],
        ['Từ mới hiện trên thẻ: hình, phiên âm, nghĩa. Em bấm loa để nghe đọc, nhớ rồi thì sang phần kiểm tra.', async (p) => {
          await p.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' }).waitFor()
          await wait(p, 5200)
          await click(p, p.getByRole('button', { name: 'Nghe', exact: true }))
          await wait(p, 1500)
          await answer(p, 1)
        }],
        ['Câu hỏi có nhiều kiểu: chọn nghĩa, chọn từ, nhìn hình, nghe và gõ lại.', (p) => answer(p, 3, { pause: 700 })],
        ['Trả lời sai thì app cho xem đáp án đúng, rồi hỏi lại sau.', (p) => answer(p, 2, { wrongAt: 0, pause: 1200 })],
        ['Học hết từ của buổi, em nhận sao và có thể được một hộp mù.', async (p) => {
          await answer(p, 30, { pause: 250 })
          await p.getByRole('heading', { name: 'Xong buổi học!' }).waitFor({ timeout: 20_000 })
          await wait(p, 2800)
        }],
      ],
    },
    {
      id: '16', role: 's', who: 'Học sinh', title: 'Ôn tập, nghe và gõ, ôn nhanh',
      start: async (p) => {
        await p.goto(classUrl)
        await p.getByRole('button', { name: 'Bắt đầu ôn' }).waitFor()
        await jump(p, p.getByText('Ôn tập hôm nay'))
      },
      steps: [
        ['App nhớ giúp em từ nào sắp quên. Mỗi ngày em bấm Bắt đầu ôn để ôn đúng những từ đó.', async (p) => {
          await wait(p, 1800)
          await click(p, p.getByRole('button', { name: 'Bắt đầu ôn' }))
          await answer(p, 2, { pause: 700 })
        }],
        ['Bài Nghe và gõ: em nghe app đọc từ tiếng Anh, rồi chọn nghĩa hoặc gõ lại từ.', async (p) => {
          await p.goto(classUrl)
          await click(p, p.getByRole('button', { name: 'Nghe & gõ' }))
          await answer(p, 3, { pause: 800 })
        }],
        ['Ôn nhanh sáu mươi giây: trả lời càng nhiều câu đúng càng tốt, rồi phá kỷ lục của chính mình.', async (p) => {
          await p.goto(classUrl)
          await click(p, p.getByRole('button', { name: /⚡ Ôn nhanh/ }))
          await wait(p, 900)
          await click(p, p.getByRole('button', { name: 'Bắt đầu!' }))
          const options = p.locator('button:has(span.rounded-lg)')
          for (let i = 0; i < 9; i++) {
            const text = (await p.getByTestId('speed-prompt').textContent()).trim()
            const label = await p.locator('.font-extrabold', { hasText: /Nghĩa của từ|Từ nào có nghĩa là/ }).first().textContent()
            const want = label.includes('Nghĩa của từ') ? WORDS[text] : WORD_OF[text]
            const texts = (await options.allTextContents()).map((x) => x.slice(1).trim())
            await options.nth(Math.max(0, texts.indexOf(want))).click()
            await wait(p, 850)
          }
        }],
      ],
    },
    {
      id: '17', role: 's', who: 'Học sinh', title: 'Xếp loại từ, sổ từ và nhóm từ',
      start: async (p) => {
        await p.goto(classUrl)
        await p.getByRole('tab', { name: dm(last) }).click()
        await p.getByRole('button', { name: /🧩 Xếp loại từ/ }).waitFor()
        await jump(p, p.getByRole('button', { name: /🧩 Xếp loại từ/ }))
      },
      steps: [
        ['Bài Xếp loại từ: em xem từ này là danh từ, động từ hay tính từ, rồi bỏ vào đúng hộp.', async (p) => {
          await click(p, p.getByRole('button', { name: /🧩 Xếp loại từ/ }).first())
          for (let i = 0; i < 4; i++) {
            const word = (await p.getByTestId('sort-word').textContent()).trim()
            await wait(p, 800)
            await click(p, p.getByRole('button', { name: POS_LABEL[POS[word]] ?? 'Danh từ (n)' }))
            await wait(p, 700)
            await p.getByRole('button', { name: 'Tiếp →' }).click()
          }
        }],
        ['Em có sổ từ riêng để ghi từ cô yêu cầu soạn, từ chưa thuộc, hoặc từ chưa hiểu.', async (p) => {
          await p.goto(classUrl)
          await p.getByRole('tab', { name: dm(last) }).click()
          await show(p, p.getByRole('heading', { name: /Sổ từ của em/ }))
          await wait(p, 1200)
          await type(p, p.getByLabel('Từ tiếng Anh').last(), 'table')
          await type(p, p.getByLabel('Nghĩa').last(), 'cái bàn')
          await click(p, p.getByRole('button', { name: 'Thêm', exact: true }).last())
          await wait(p, 900)
        }],
        ['Em cũng tự gom từ thành nhóm theo ý thích, rồi học riêng từng nhóm.', async (p) => {
          await p.goto(`${classUrl}/groups`)
          const b = p.getByRole('button', { name: /▶ Học nhóm này/ }).first()
          await b.waitFor()
          await wait(p, 1800)
          await point(p, b)
          await wait(p, 900)
          await scrollBy(p, 500)
        }],
      ],
    },
    {
      id: '18', role: 's', who: 'Học sinh', title: 'Làm và nộp bài tập',
      start: async (p) => {
        await p.goto(classUrl)
        await jump(p, p.getByTestId('class-homework'))
      },
      steps: [
        ['Bài còn phải làm hiện ngay đầu trang lớp, kèm hạn nộp. Gần hết hạn, app gửi thông báo nhắc em.', async (p) => {
          await wait(p, 3000)
        }],
        ['Bài chụp vở: em bấm Nộp ảnh, rồi chụp hoặc chọn ảnh trang vở.', async (p) => {
          await click(p, p.getByTestId('class-homework').getByRole('link').filter({ hasText: 'Nộp ảnh' }).first())
          await p.getByTestId('photo-input').waitFor({ state: 'attached' })
          await wait(p, 1000)
          await p.getByTestId('photo-input').setInputFiles({ name: 'vo.jpg', mimeType: 'image/jpeg', buffer: await shared.notebook() })
          await p.getByText(/Ảnh bài làm \(1\//).waitFor({ timeout: 20_000 })
          await wait(p, 900)
        }],
        ['Xem lại ảnh cho rõ rồi bấm Nộp bài. Nộp đúng hạn được hai mươi sao.', async (p) => {
          const b = p.getByRole('button', { name: '📤 Nộp bài' })
          await show(p, b)
          await wait(p, 800)
          await click(p, b)
          await wait(p, 2200)
        }],
        ['Khi cô chấm xong, em thấy điểm và lời nhận xét của cô ở đây.', async (p) => {
          await p.goto(classUrl)
          const done = p.getByTestId('class-homework').locator('summary').filter({ hasText: 'Bài đã xong' })
          await click(p, done)
          await wait(p, 700)
          await scrollBy(p, 330)
          await wait(p, 2200)
        }],
      ],
    },
    {
      id: '19', role: 's', who: 'Học sinh', title: 'Làm bài kiểm tra',
      start: async (p) => {
        await p.goto(classUrl)
        await p.getByTestId('class-tests').waitFor()
      },
      steps: [
        ['Khi cô mở bài kiểm tra, trang lớp có khung báo. Em bấm Làm bài để xem luật trước.', async (p) => {
          await wait(p, 900)
          await click(p, p.getByTestId('test-item').filter({ hasText: 'Kiểm tra nhanh' }).getByRole('button', { name: 'Làm bài' }))
          await p.getByTestId('test-intro').waitFor()
          await wait(p, 1800)
        }],
        ['Bấm Bắt đầu là đồng hồ chạy. Mỗi câu chốt rồi thì không đổi được.', async (p) => {
          await click(p, p.getByRole('button', { name: 'Bắt đầu', exact: true }))
          await p.getByTestId('test-quiz').waitFor()
          for (let i = 0; i < 5; i++) {
            const kind = (await p.getByTestId('test-quiz').locator('p').first().textContent()).trim()
            const prompt = (await p.getByTestId('test-prompt').textContent()).trim()
            await wait(p, 700)
            const box = p.getByLabel('Từ tiếng Anh em gõ')
            if (await box.isVisible()) await type(p, box, WORD_OF[prompt])
            else await click(p, p.getByRole('radio', { name: /nghĩa của/i.test(kind) && WORDS[prompt] ? WORDS[prompt] : (WORD_OF[prompt] ?? WORDS[prompt]), exact: true }))
            await wait(p, 300)
            await p.getByRole('button', { name: 'Chốt câu này →' }).click()
            await wait(p, 400)
          }
        }],
        ['Làm xong em bấm Nộp bài và thấy điểm ngay. Đáp án từng câu mở ra sau khi bài đóng.', async (p) => {
          await click(p, p.getByRole('button', { name: '📨 Nộp bài' }))
          await p.getByTestId('test-result').waitFor()
          await top(p)
          await wait(p, 2600)
        }],
      ],
    },
    {
      id: '20', role: 's', who: 'Học sinh', title: 'Lời hứa của em và tự nộp bài',
      start: async (p) => {
        await p.goto(classUrl)
        await jump(p, p.getByTestId('promises'))
      },
      steps: [
        ['Em tự đặt lời hứa với bản thân, ví dụ mỗi ngày ôn mười từ.', async (p) => {
          await wait(p, 1500)
          await click(p, p.getByRole('button', { name: /Đặt lời hứa mới/ }))
          const f = p.getByTestId('goal-form')
          await show(p, f)
          for (const name of ['10', '5 ngày']) {
            await click(p, f.getByRole('button', { name, exact: true }).or(f.getByRole('radio', { name, exact: true })).first())
            await wait(p, 500)
          }
          await click(p, f.getByRole('button', { name: /Em hứa/ }))
          await wait(p, 1200)
        }],
        ['App tự đánh dấu từng ngày. Giữ lời liên tục thì có huy hiệu ngọn lửa.', async (p) => {
          await show(p, p.getByTestId('promises'))
          await wait(p, 2800)
        }],
        ['Làm thêm bài ở nhà, em bấm Tự nộp bài cho cô, ghi tên bài và viết vài câu hoặc gửi ảnh.', async (p) => {
          await click(p, p.getByRole('link', { name: /Tự nộp bài cho cô/ }))
          await type(p, p.getByLabel('Đây là bài gì?'), 'Đặt câu với từ mới')
          await type(p, p.getByLabel('Hoặc viết bài / lời nhắn cho cô'), 'I go to school by bus.')
        }],
        ['Xem kỹ rồi hãy nộp, vì nộp rồi thì không sửa được.', async (p) => {
          const b = p.getByRole('button', { name: '📤 Nộp cho cô' })
          await show(p, b)
          await wait(p, 700)
          await click(p, b)
          await wait(p, 1800)
        }],
      ],
    },
    {
      id: '21', role: 's', who: 'Học sinh', title: 'Sao, bảng thi đua và Sân lớp',
      start: async (p) => {
        await p.goto(`${BASE}/app`)
        await jump(p, p.getByTestId('daily-goal'))
      },
      steps: [
        ['Trả lời đúng là được sao. Vòng tròn cho em biết hôm nay còn bao nhiêu sao nữa là đạt mục tiêu.', async (p) => {
          await wait(p, 3500)
        }],
        ['Em đổi mục tiêu cho vừa sức mình.', async (p) => {
          const d = p.getByTestId('daily-goal')
          await click(p, d.getByRole('button', { name: '🎯 Đổi mục tiêu' }))
          await wait(p, 800)
          await click(p, d.getByRole('radio', { name: /Vừa sức/ }))
          await wait(p, 1200)
        }],
        ['Bảng thi đua cho thấy tổng số sao của từng bạn và số sao mới trong tuần.', async (p) => {
          await p.goto(`${classUrl}/leaderboard`)
          await wait(p, 1500)
          await scrollBy(p, 380)
          await wait(p, 1500)
        }],
        ['Ở Sân lớp, linh vật của em đi chơi cùng các bạn và khoe tin vui hôm nay.', async (p) => {
          await p.goto(`${classUrl}/yard`)
          await p.getByTestId('yard-kid').first().waitFor()
          await wait(p, 900)
          await scrollBy(p, 200)
          await wait(p, 3500)
        }],
      ],
    },
    {
      id: '22', role: 's', who: 'Học sinh', title: 'Hộp mù và bộ sưu tập linh vật',
      start: async (p) => {
        await p.goto(`${BASE}/app/boxes`)
        await p.getByRole('heading', { name: /Hộp chưa bóc/ }).waitFor()
      },
      steps: [
        ['Hộp mù có được nhờ chăm học: học xong một buổi, học nhiều ngày liền, hoặc làm đủ bài tập đúng hạn. Hộp không bán.', async (p) => {
          await wait(p, 2500)
          await show(p, p.getByRole('heading', { name: /Hộp chưa bóc/ }))
          await wait(p, 2000)
        }],
        ['Em chạm vào hộp để bóc và xem được linh vật nào.', async (p) => {
          await click(p, p.getByRole('button', { name: /^Bóc hộp/ }).first())
          await wait(p, 900)
          await click(p, p.getByRole('button', { name: '✨ Bóc hộp!' }))
          await wait(p, 3200)
          await click(p, p.getByRole('button', { name: 'Tuyệt!' }))
        }],
        ['Gom đủ một bộ thì mở được khung ảnh đại diện, hiện trên Bảng thi đua của lớp.', async (p) => {
          await show(p, p.getByRole('heading', { name: 'Bộ sưu tập' }))
          await wait(p, 1200)
          const b = p.getByRole('button', { name: 'Đeo khung', exact: true }).first()
          if (await b.count()) await click(p, b)
          await wait(p, 2200)
        }],
        ['Vậy là hết các chức năng của Sổ Từ. Chúc các em học vui!', async (p) => {
          await scrollBy(p, 450)
          await wait(p, 1800)
        }],
      ],
    },
  ]
}
