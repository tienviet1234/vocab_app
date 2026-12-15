import { Btn } from '@/components/ui'
import { AnimIcon } from '@/components/AnimIcon'

export type Speak = (text: string, opts?: { slow?: boolean }) => void

/** "Nghe" (speaker icon) + "🐢 Nghe chậm" — only shown when the device can read English aloud (useSpeech). */
export function SpeakButtons({ word, speak, big = false }: { word: string; speak: Speak; big?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <Btn kind="soft" size={big ? 'lg' : 'sm'} onClick={() => speak(word)}><AnimIcon name="speaker" size={big ? 28 : 20} />{big ? 'Nghe lại' : 'Nghe'}</Btn>
      <Btn kind="ghost" size={big ? 'lg' : 'sm'} onClick={() => speak(word, { slow: true })}>🐢 Nghe chậm</Btn>
    </div>
  )
}
