'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'
import { providerApi } from '@/lib/provider-api'
import { api, type Category, type City } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export default function SetupPage() {
  const { getToken } = useAuth()
  const router = useRouter()

  const [categories, setCategories] = useState<Category[]>([])
  const [cities, setCities] = useState<City[]>([])
  const [loading, setLoading] = useState(true)

  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [cityId, setCityId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function init() {
      try {
        // Check if profile already exists → redirect to cabinet
        const token = await getToken()
        try {
          await providerApi.getProfile(token)
          router.replace('/pro/bookings')
          return
        } catch {
          // No profile — this is expected, continue with setup
        }

        const [cats, cits] = await Promise.all([
          api.getCategories().catch(() => []),
          api.getCities().catch(() => []),
        ])
        setCategories(cats)
        setCities(cits)
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [getToken, router])

  const handleSubmit = async () => {
    if (!name.trim() || !categoryId || !cityId) return

    try {
      setSaving(true)
      setError(null)
      const token = await getToken()
      await providerApi.setupProfile(token, {
        name: name.trim(),
        categoryId,
        cityId,
      })
      router.push('/pro/bookings')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка створення профілю')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Завантаження...</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold">Створіть профіль майстра</h1>
          <p className="text-muted-foreground mt-2">
            Заповніть основну інформацію, щоб клієнти могли вас знайти.
          </p>
        </div>

        <div className="bg-card rounded-2xl border p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium mb-1.5">Ваше ім&apos;я або назва *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ірина Мельник"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Категорія послуг *</label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger>
                <SelectValue>
                  {(value: string | null) =>
                    categories.find((c) => c.id === value)?.nameUk ?? (
                      <span className="text-muted-foreground">Оберіть категорію</span>
                    )
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.nameUk}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Місто *</label>
            <Select value={cityId} onValueChange={setCityId}>
              <SelectTrigger>
                <SelectValue>
                  {(value: string | null) =>
                    cities.find((c) => c.id === value)?.nameUk ?? (
                      <span className="text-muted-foreground">Оберіть місто</span>
                    )
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {cities.map((city) => (
                  <SelectItem key={city.id} value={city.id}>
                    {city.nameUk}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {error && (
            <div className="text-red-600 text-sm bg-red-50 rounded-xl px-4 py-3">{error}</div>
          )}

          <Button
            onClick={handleSubmit}
            disabled={saving || !name.trim() || !categoryId || !cityId}
            className="w-full"
          >
            {saving ? 'Створюємо...' : 'Створити профіль'}
          </Button>

          <p className="text-xs text-muted-foreground text-center">
            Після створення ви зможете додати послуги, розклад і опублікувати профіль.
          </p>
        </div>
      </div>
    </div>
  )
}
