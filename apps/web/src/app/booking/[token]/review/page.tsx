'use client'

import { useState, useEffect, use } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api, type BookingStatus } from '@/lib/api'

function StarRating({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0)

  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(star)}
          onMouseEnter={() => setHover(star)}
          onMouseLeave={() => setHover(0)}
          className="p-0.5 transition-transform hover:scale-110"
          aria-label={`${star} з 5`}
        >
          <svg
            className={`w-9 h-9 transition-colors ${
              star <= (hover || value)
                ? 'text-amber-400 fill-amber-400'
                : 'text-ocean-200 fill-ocean-200'
            }`}
            viewBox="0 0 24 24"
          >
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
        </button>
      ))}
    </div>
  )
}

export default function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const [booking, setBooking] = useState<BookingStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    api.getBookingStatus(token)
      .then(setBooking)
      .catch((err) => setError(err instanceof Error ? err.message : 'Помилка завантаження'))
      .finally(() => setLoading(false))
  }, [token])

  const handleSubmit = async () => {
    if (rating === 0) {
      setError('Оберіть оцінку')
      return
    }
    try {
      setSubmitting(true)
      setError(null)
      await api.submitReview(token, {
        rating,
        comment: comment.trim() || undefined,
      })
      setSubmitted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка відправки')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <main className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-ocean-100 p-6 animate-pulse">
          <div className="h-6 bg-muted rounded w-48 mb-4" />
          <div className="h-10 bg-muted rounded mb-3" />
          <div className="h-24 bg-muted rounded" />
        </div>
      </main>
    )
  }

  if (!booking) {
    return (
      <main className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-ocean-100 p-6 text-center">
          <p className="text-ocean-600">{error ?? 'Бронювання не знайдено'}</p>
        </div>
      </main>
    )
  }

  // Бронювання ще не завершене
  if (booking.status !== 'completed') {
    return (
      <main className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-ocean-100 p-6 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-amber-100 flex items-center justify-center">
            <svg className="w-6 h-6 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <p className="text-ocean-700 font-medium">Відгук можна залишити лише після завершення послуги</p>
          <Link href={`/booking/${token}`} className="inline-block mt-4 text-sm text-primary hover:underline">
            Повернутися до статусу заявки
          </Link>
        </div>
      </main>
    )
  }

  // Відгук вже залишено
  if (booking.hasReview) {
    return (
      <main className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-ocean-100 p-6 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-ocean-100 flex items-center justify-center">
            <svg className="w-6 h-6 text-ocean-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="text-ocean-700 font-medium">Ви вже залишили відгук</p>
          <p className="text-sm text-ocean-500 mt-1">Дякуємо за вашу оцінку!</p>
          <Link href={`/p/${booking.providerSlug}`} className="inline-block mt-4 text-sm text-primary hover:underline">
            Переглянути профіль майстра
          </Link>
        </div>
      </main>
    )
  }

  // Успішно відправлено
  if (submitted) {
    return (
      <main className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-ocean-100 p-6 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-green-100 flex items-center justify-center">
            <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-ocean-900 mb-1">Дякуємо за відгук!</h2>
          <p className="text-sm text-ocean-500">Ваша оцінка допоможе іншим клієнтам.</p>
          <Link href={`/p/${booking.providerSlug}`} className="inline-block mt-4 text-sm text-primary hover:underline">
            Переглянути профіль майстра
          </Link>
        </div>
      </main>
    )
  }

  // Форма відгуку
  return (
    <main className="max-w-lg mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl border border-ocean-100 overflow-hidden">
        <div className="px-6 py-5 bg-ocean-50">
          <h1 className="text-lg font-bold text-ocean-900">Залишити відгук</h1>
          <p className="text-sm text-ocean-600 mt-1">
            {booking.serviceName} — {booking.providerName}
          </p>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="text-red-600 text-sm bg-red-50 rounded-xl px-4 py-3">{error}</div>
          )}

          {/* Оцінка */}
          <div>
            <label className="block text-sm font-medium text-ocean-700 mb-2">Ваша оцінка</label>
            <StarRating value={rating} onChange={setRating} />
          </div>

          {/* Коментар */}
          <div>
            <label className="block text-sm font-medium text-ocean-700 mb-2">
              Коментар <span className="text-ocean-400 font-normal">(необов&apos;язково)</span>
            </label>
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Розкажіть про ваш досвід..."
            />
            <div className="text-xs text-ocean-400 text-right mt-1">{comment.length}/1000</div>
          </div>

          <Button
            onClick={handleSubmit}
            disabled={submitting || rating === 0}
            className="w-full"
          >
            {submitting ? 'Відправляємо...' : 'Відправити відгук'}
          </Button>

          <Link
            href={`/booking/${token}`}
            className="block text-center text-sm text-ocean-500 hover:text-ocean-700 transition-colors"
          >
            Повернутися до статусу заявки
          </Link>
        </div>
      </div>
    </main>
  )
}
