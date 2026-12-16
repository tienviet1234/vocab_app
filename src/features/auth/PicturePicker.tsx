import { C } from '@/constants/colors'
import { MascotArt } from '@/features/boxes/MascotArt'
import { MASCOTS } from '../../../server/src/utils/mascots'
import { PICTURE_IDS, pictureName, type PictureId } from '../../../server/src/utils/familyRules'

/**
 * The 9 secret animals as big tap targets (a 6-year-old's finger). Names are spoken by
 * screen readers; on screen the picture is the answer. `onPick` fires on tap — the card page
 * logs in straight away, the sign-up form just remembers the choice.
 */
export function PicturePicker({ value, onPick, disabled = false, label }: {
  value?: PictureId | null; onPick: (id: PictureId) => void; disabled?: boolean; label: string
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label={label} data-testid="picture-picker">
      {PICTURE_IDS.map((id) => {
        const mascot = MASCOTS.find((m) => m.id === id)!
        const on = value === id
        return (
          <button
            key={id} type="button" role="radio" aria-checked={on} aria-label={pictureName(id)} disabled={disabled} onClick={() => onPick(id)}
            className="flex aspect-square items-center justify-center rounded-[22px] transition hover:brightness-[0.97] active:scale-95 disabled:opacity-60"
            style={{ background: on ? C.brandSoft : C.white, border: `3px solid ${on ? C.brand : C.line}` }}
          >
            <MascotArt mascot={mascot} size={84} />
          </button>
        )
      })}
    </div>
  )
}
