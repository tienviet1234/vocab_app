import { Btn } from '@/components/ui'

export type Speak = (text: string, opts?: { slow?: boolean }) => void

/** "🔊 Nghe" + "🐢 Nghe chậm" — only shown when the device can read English aloud (useSpeech). */
export function SpeakButtons({ word, speak, big = false }: { word: string; speak: Speak; big?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <Btn kind="soft" size={big ? 'lg' : 'sm'} onClick={() => speak(word)}>{big ? '🔊 Nghe lại' : '🔊 Nghe'}</Btn>
      <Btn kind="ghost" size={big ? 'lg' : 'sm'} onClick={() => speak(word, { slow: true })}>🐢 Nghe chậm</Btn>
    </div>
  )
}
