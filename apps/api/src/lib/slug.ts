const translitMap: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye',
  ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ю: 'yu',
  я: 'ya', ь: '', "'": '', '\u2019': '', '\u02BC': '',
}

export function generateSlug(name: string): string {
  const transliterated = name
    .toLowerCase()
    .trim()
    .split('')
    .map((c) => translitMap[c] ?? c)
    .join('')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  const suffix = crypto.randomUUID().slice(-6)
  return transliterated ? `${transliterated}-${suffix}` : `master-${suffix}`
}
