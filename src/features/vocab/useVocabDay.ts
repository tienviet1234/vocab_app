import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { initialDay, todayISO } from '@/business/lessonDays'
import { vocabService } from '@/lib/vocabService'

/** Day list + words of the selected day for one class, and a refresh after writes. */
export function useVocabDay(classId: string) {
  const today = todayISO()
  const qc = useQueryClient()
  const days = useQuery({ queryKey: ['vocab-days', classId], queryFn: () => vocabService.days(classId) })
  const [picked, setPicked] = useState<string | null>(null)
  // Until the user picks, follow the data: today if it has words, else the newest day.
  const date = picked ?? (days.data ? initialDay(days.data, today) : today)
  const words = useQuery({
    queryKey: ['vocab-words', classId, date],
    queryFn: () => vocabService.ofDay(classId, date),
    enabled: !!days.data,
  })
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['vocab-days', classId] }),
    qc.invalidateQueries({ queryKey: ['vocab-words', classId, date] }),
  ])
  return { today, date, setDate: setPicked, days, words, refresh }
}
