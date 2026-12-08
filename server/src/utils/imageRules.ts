/**
 * Pictures for words (phase 10) — pure rules, unit tested (imageRules.test.ts) and
 * imported directly by the frontend, so it must import nothing (scripts/checkSharedImports.mjs).
 *
 * A word can carry an emoji and/or one small uploaded picture. Only the class's teacher
 * sets them. Uploaded pictures are shrunk on the teacher's device (~320 px, WebP) and
 * kept in the app's own database — nothing goes to an outside service (children's data).
 * Web links are not accepted on purpose.
 */

// ─── Emoji ──────────────────────────────────────────────────────────────────

/** Longest emoji text kept (UTF-16 units): room for one family/flag sequence or 2–3 simple emoji. */
export const EMOJI_MAX_LENGTH = 16

// Joiner (200D), variation selector (FE0F), keycap (20E3), tag characters (E0020–E007F).
const ch = (code: number) => String.fromCodePoint(code)
const JOINERS = `[${ch(0x200d)}${ch(0xfe0f)}${ch(0x20e3)}${ch(0xe0020)}-${ch(0xe007f)}]`
const EMOJI_PART = new RegExp(`^(?:[#*0-9]|\\p{Extended_Pictographic}|\\p{Emoji_Modifier}|\\p{Regional_Indicator}|${JOINERS})+$`, 'u')
const EMOJI_CORE = new RegExp(`\\p{Extended_Pictographic}|\\p{Regional_Indicator}|${ch(0x20e3)}`, 'u')

/** What gets stored: spaces removed. '' = no emoji. */
export const cleanEmoji = (s: string) => s.replace(/\s+/g, '')

/** Emoji only (no letters, digits or punctuation), at least one real emoji. */
export function isEmojiOnly(s: string): boolean {
  return EMOJI_PART.test(s) && EMOJI_CORE.test(s)
}

/** Why an emoji cannot be saved ('' clears it), or null. */
export function emojiProblem(raw: string): string | null {
  const s = cleanEmoji(raw)
  if (!s) return null
  if (s.length > EMOJI_MAX_LENGTH) return 'Emoji dài quá, chỉ chọn 1–2 hình thôi.'
  if (!isEmojiOnly(s)) return 'Ô này chỉ nhận emoji (không nhận chữ hay số).'
  return null
}

/**
 * Emoji suggested for common words of English for children. Multi-word keys use `_`.
 * A suggestion is only a starting point: the teacher sees it before it is saved and
 * can change or remove it.
 */
const EMOJI_TABLE = `
apple:🍎 banana:🍌 orange:🍊 grape:🍇 strawberry:🍓 cherry:🍒 lemon:🍋 watermelon:🍉 pineapple:🍍 mango:🥭
peach:🍑 pear:🍐 coconut:🥥 kiwi:🥝 tomato:🍅 carrot:🥕 corn:🌽 potato:🥔 onion:🧅 mushroom:🍄
broccoli:🥦 cucumber:🥒 pepper:🫑 garlic:🧄 bread:🍞 cake:🍰 cookie:🍪 candy:🍬 chocolate:🍫 ice_cream:🍦
pizza:🍕 hamburger:🍔 burger:🍔 sandwich:🥪 noodle:🍜 noodles:🍜 rice:🍚 egg:🥚 cheese:🧀 milk:🥛
juice:🧃 water:💧 tea:🍵 coffee:☕ soup:🍲 meat:🍖 chicken:🐔 fish:🐟 salad:🥗 sausage:🌭
hot_dog:🌭 french_fries:🍟 chips:🍟 popcorn:🍿 honey:🍯 donut:🍩 doughnut:🍩 pie:🥧 breakfast:🍳 lunch:🍱
dinner:🍽️ food:🍽️ fruit:🍎 vegetable:🥦 cat:🐱 kitten:🐱 dog:🐶 puppy:🐶 bird:🐦 duck:🦆
cow:🐮 pig:🐷 horse:🐴 sheep:🐑 goat:🐐 rabbit:🐰 bunny:🐰 mouse:🐭 rat:🐀 hamster:🐹
lion:🦁 tiger:🐯 bear:🐻 panda:🐼 monkey:🐒 elephant:🐘 giraffe:🦒 zebra:🦓 fox:🦊 wolf:🐺
frog:🐸 snake:🐍 turtle:🐢 crocodile:🐊 dolphin:🐬 whale:🐳 shark:🦈 octopus:🐙 crab:🦀 shrimp:🦐
butterfly:🦋 bee:🐝 ant:🐜 spider:🕷️ snail:🐌 owl:🦉 penguin:🐧 parrot:🦜 eagle:🦅 hen:🐔
camel:🐫 kangaroo:🦘 deer:🦌 hippo:🦛 rhino:🦏 dinosaur:🦕 unicorn:🦄 dragon:🐉 bat:🦇 animal:🐾
pet:🐾 zoo:🦁 farm:🚜 tree:🌳 flower:🌸 rose:🌹 sunflower:🌻 leaf:🍃 grass:🌱 plant:🪴
forest:🌲 mountain:⛰️ river:🏞️ sea:🌊 beach:🏖️ island:🏝️ lake:🏞️ sun:☀️ moon:🌙 star:⭐
sky:🌤️ cloud:☁️ rain:🌧️ rainy:🌧️ snow:❄️ snowy:❄️ wind:💨 windy:💨 sunny:☀️ cloudy:☁️
storm:⛈️ rainbow:🌈 fire:🔥 hot:🥵 cold:🥶 weather:🌦️ spring:🌸 summer:☀️ autumn:🍂 fall:🍂
winter:⛄ snowman:⛄ earth:🌍 world:🌍 house:🏠 home:🏠 school:🏫 hospital:🏥 shop:🏪 store:🏪
supermarket:🛒 market:🛒 park:🏞️ library:📚 bank:🏦 hotel:🏨 restaurant:🍽️ church:⛪ castle:🏰 city:🏙️
bridge:🌉 street:🛣️ road:🛣️ door:🚪 window:🪟 bed:🛏️ chair:🪑 table:🍽️ sofa:🛋️ lamp:💡
bathroom:🛁 bath:🛁 shower:🚿 toilet:🚽 kitchen:🍳 bedroom:🛏️ garden:🌷 key:🔑 clock:🕒 watch:⌚
phone:📱 telephone:☎️ computer:💻 television:📺 tv:📺 camera:📷 radio:📻 robot:🤖 car:🚗 bus:🚌
taxi:🚕 bike:🚲 bicycle:🚲 motorbike:🏍️ train:🚆 plane:✈️ airplane:✈️ ship:🚢 boat:⛵ truck:🚚
helicopter:🚁 rocket:🚀 ambulance:🚑 tractor:🚜 book:📖 notebook:📓 pen:🖊️ pencil:✏️ ruler:📏 eraser:🧽
rubber:🧽 bag:🎒 schoolbag:🎒 backpack:🎒 scissors:✂️ crayon:🖍️ paper:📄 glue:🧴 desk:🪑
teacher:🧑‍🏫 student:🧑‍🎓 pupil:🧑‍🎓 classroom:🏫 class:🏫 lesson:📚 homework:📝 test:📝 exam:📝 map:🗺️
globe:🌍 ball:⚽ football:⚽ soccer:⚽ basketball:🏀 tennis:🎾 volleyball:🏐 baseball:⚾ badminton:🏸 kite:🪁
doll:🪆 teddy_bear:🧸 toy:🧸 balloon:🎈 gift:🎁 present:🎁 party:🎉 birthday:🎂 game:🎲 puzzle:🧩
guitar:🎸 piano:🎹 drum:🥁 violin:🎻 music:🎵 song:🎵 movie:🎬 film:🎬 picture:🖼️ photo:📷
hat:🎩 cap:🧢 shirt:👕 t-shirt:👕 dress:👗 skirt:👗 jeans:👖 trousers:👖 pants:👖 shorts:🩳
shoe:👟 shoes:👟 sock:🧦 socks:🧦 boot:🥾 boots:🥾 coat:🧥 jacket:🧥 scarf:🧣 glove:🧤
gloves:🧤 glasses:👓 umbrella:☂️ ring:💍 crown:👑 clothes:👕 head:🗣️ face:🙂 eye:👁️ eyes:👀
ear:👂 nose:👃 mouth:👄 tooth:🦷 teeth:🦷 tongue:👅 hand:✋ finger:☝️ arm:💪 leg:🦵
foot:🦶 feet:🦶 hair:💇 heart:❤️ brain:🧠 bone:🦴 body:🧍 baby:👶 boy:👦 girl:👧
man:👨 woman:👩 child:🧒 kid:🧒 people:🧑‍🤝‍🧑 family:👨‍👩‍👧 mother:👩 mom:👩 mum:👩 father:👨
dad:👨 brother:👦 sister:👧 grandmother:👵 grandma:👵 grandfather:👴 grandpa:👴 friend:🧑‍🤝‍🧑 doctor:🧑‍⚕️ nurse:🧑‍⚕️
farmer:🧑‍🌾 chef:🧑‍🍳 police:👮 policeman:👮 firefighter:🧑‍🚒 pilot:🧑‍✈️ singer:🎤 dancer:💃 artist:🧑‍🎨
astronaut:🧑‍🚀 king:🤴 queen:👸 prince:🤴 princess:👸 happy:😀 sad:😢 angry:😠 tired:😫 sleepy:😴
hungry:🤤 thirsty:🥤 scared:😨 afraid:😨 surprised:😮 sick:🤒 bored:🥱 excited:🤩 smile:😊 laugh:😂
cry:😭 love:❤️ run:🏃 walk:🚶 swim:🏊 jump:🤸 dance:💃 sing:🎤 read:📖 write:✍️
draw:🎨 paint:🎨 sleep:😴 eat:🍽️ drink:🥤 cook:🍳 play:🎮 climb:🧗 ride:🚴 fly:🕊️
listen:👂 look:👀 see:👀 watch_tv:📺 study:📚 learn:📚 clap:👏 wave:👋 think:🤔 talk:💬
speak:💬 call:📞 wash:🧼 brush:🪥 toothbrush:🪥 soap:🧼 shopping:🛍️ money:💰 time:⏰
red:🔴 blue:🔵 green:🟢 yellow:🟡 purple:🟣 brown:🟤 black:⚫ white:⚪ pink:🩷 color:🎨
colour:🎨 circle:⭕ square:🟥 triangle:🔺 one:1️⃣ two:2️⃣ three:3️⃣ four:4️⃣ five:5️⃣ six:6️⃣
seven:7️⃣ eight:8️⃣ nine:9️⃣ ten:🔟 big:🐘 small:🐭 morning:🌅 night:🌃 day:🌞 week:📅
month:📅 year:📅 calendar:📅 christmas:🎄 halloween:🎃 egg_hunt:🥚 snowball:❄️ sport:🏅 medal:🏅 cup:🏆
`

const IRREGULAR_PLURAL: Record<string, string> = {
  children: 'child', mice: 'mouse', feet: 'foot', teeth: 'tooth', men: 'man', women: 'woman', geese: 'goose', people: 'people',
}

let table: Map<string, string> | null = null
function emojiTable(): Map<string, string> {
  if (!table) {
    table = new Map()
    for (const entry of EMOJI_TABLE.split(/\s+/)) {
      const at = entry.indexOf(':')
      if (at > 0) table.set(entry.slice(0, at).replace(/_/g, ' '), entry.slice(at + 1))
    }
  }
  return table
}

/** Every built-in suggestion (for tests: each must be an emoji the server accepts). */
export const suggestionEntries = (): [string, string][] => [...emojiTable().entries()]

/** Lookup key: lower case, tidy spaces, no leading article, no final punctuation. */
export function emojiKey(word: string): string {
  return word.normalize('NFC').toLowerCase().trim().replace(/[.!?,;:]+$/, '').replace(/\s+/g, ' ').replace(/^(a|an|the) /, '')
}

/** Possible singular forms of the LAST word ("red apples" → "red apple"). */
function singulars(key: string): string[] {
  const m = /^(.*?)([a-z'-]+)$/.exec(key)
  if (!m) return []
  const [, head, last] = m
  const out: string[] = []
  if (IRREGULAR_PLURAL[last]) out.push(IRREGULAR_PLURAL[last])
  if (last.endsWith('ies') && last.length > 4) out.push(`${last.slice(0, -3)}y`)
  if (last.endsWith('ves')) out.push(`${last.slice(0, -3)}f`, `${last.slice(0, -3)}fe`)
  if (/(?:s|x|z|ch|sh|o)es$/.test(last)) out.push(last.slice(0, -2))
  if (last.endsWith('s') && !last.endsWith('ss')) out.push(last.slice(0, -1))
  return out.map((s) => head + s)
}

/** The suggested emoji for a word, '' when there is none. */
export function suggestEmoji(word: string): string {
  const key = emojiKey(word)
  if (!key) return ''
  const t = emojiTable()
  const direct = t.get(key)
  if (direct) return direct
  for (const s of singulars(key)) {
    const hit = t.get(s)
    if (hit) return hit
  }
  return ''
}

// ─── Uploaded pictures ──────────────────────────────────────────────────────

/** Longest side the device shrinks a picture to before uploading. */
export const IMAGE_SIDE = 320
/** Largest picture the server keeps (the device aims well below: ~15–25 KB). */
export const IMAGE_MAX_BYTES = 60 * 1024
/** Pictures per class (≈ 30 MB at the usual size — the free database holds 512 MB). */
export const IMAGE_PER_CLASS_MAX = 1500
/** Base64 text of the largest picture, for request validation. */
export const IMAGE_MAX_BASE64 = Math.ceil(IMAGE_MAX_BYTES / 3) * 4

export type ImageMime = 'image/webp' | 'image/jpeg' | 'image/png'

/** The real type from the first bytes (never trust a file name or a declared type). SVG is never accepted. */
export function sniffImageType(b: Uint8Array): ImageMime | null {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png'
  return null
}

/** Why a picture cannot be saved, or null. */
export function imageProblem(b: Uint8Array, maxBytes: number = IMAGE_MAX_BYTES): string | null {
  if (!b.length) return 'Ảnh trống.'
  if (b.length > maxBytes) return `Ảnh còn quá nặng (${Math.round(b.length / 1024)} KB, tối đa ${maxBytes / 1024} KB).`
  if (!sniffImageType(b)) return 'Chỉ nhận ảnh WebP, JPEG hoặc PNG.'
  return null
}

/** Size the picture is drawn at: fits inside `max` × `max`, never enlarged. */
export function fitWithin(width: number, height: number, max = IMAGE_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Tries the device makes to get a picture small enough: quality first, then a smaller size. */
export const SHRINK_STEPS: readonly { side: number; quality: number }[] = [
  { side: IMAGE_SIDE, quality: 0.8 },
  { side: IMAGE_SIDE, quality: 0.6 },
  { side: 256, quality: 0.6 },
  { side: 200, quality: 0.5 },
]
