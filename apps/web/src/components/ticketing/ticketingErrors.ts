import type { TFunction } from 'i18next'
import { ApiError } from '@/lib/api'

export function ticketingErrorMessage(error: unknown, t: TFunction, fallbackKey: string) {
  if (error instanceof ApiError && error.code) {
    const translated = t(`admin:ticketing.errors.${error.code}`, { defaultValue: '' })
    if (translated) return translated
  }
  return t(fallbackKey)
}
