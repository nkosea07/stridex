import type { TFunction } from 'i18next'
import { ApiError } from '@/lib/api'

export function ticketingErrorMessage(error: unknown, t: TFunction, fallbackKey: string, errorPrefix = 'admin:ticketing.errors') {
  if (error instanceof ApiError && error.code) {
    const translated = t(`${errorPrefix}.${error.code}`, { defaultValue: '' })
    if (translated) return translated
  }
  return t(fallbackKey)
}
