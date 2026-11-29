import { afterAll, describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES, sharedResources } from '@race-tracker/i18n'
import i18n, { ensureLocaleLoaded } from '@/i18n'

const catalogs = import.meta.glob('../i18n/locales/*/*.json', { eager: true }) as Record<
  string,
  { default: Record<string, unknown> }
>

const PLACEHOLDER = /\{\{\s*[\w.]+\s*\}\}/g

function flatten(value: Record<string, unknown>, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object') {
      for (const [nested, text] of flatten(child as Record<string, unknown>, path)) out.set(nested, text)
    } else {
      out.set(path, String(child))
    }
  }
  return out
}

function placeholders(text: string) {
  return (text.match(PLACEHOLDER) ?? []).sort()
}

function byLocale() {
  const result: Record<string, Record<string, Map<string, string>>> = {}
  for (const [path, mod] of Object.entries(catalogs)) {
    const [, locale, file] = /locales\/([^/]+)\/([^/]+)\.json$/.exec(path) ?? []
    ;(result[locale] ??= {})[file] = flatten(mod.default)
  }
  return result
}

describe('web translation catalogs', () => {
  afterAll(async () => {
    await i18n.changeLanguage('en')
  })

  const locales = byLocale()
  const english = locales.en

  it('only ships languages the contract supports', () => {
    expect(Object.keys(locales).every((locale) => SUPPORTED_LOCALES.includes(locale))).toBe(true)
  })

  it.each(Object.keys(locales).filter((locale) => locale !== 'en'))('%s matches the English keys and placeholders', (locale) => {
    const problems: string[] = []
    for (const [namespace, entries] of Object.entries(locales[locale])) {
      const source = english[namespace]
      if (!source) {
        problems.push(`${locale}/${namespace} has no English catalog`)
        continue
      }
      for (const [key, text] of entries) {
        const base = key.replace(/_(zero|one|two|few|many|other)$/, '_other')
        const englishText = source.get(key) ?? source.get(base)
        if (englishText === undefined) {
          problems.push(`${locale}/${namespace}:${key} is not an English key`)
          continue
        }
        if (text.trim() === '') problems.push(`${locale}/${namespace}:${key} is empty`)
        if (placeholders(text).join('|') !== placeholders(englishText).join('|')) {
          problems.push(`${locale}/${namespace}:${key} has placeholders ${placeholders(text)} instead of ${placeholders(englishText)}`)
        }
      }
      for (const key of source.keys()) {
        if (!entries.has(key)) problems.push(`${locale}/${namespace}:${key} is missing`)
      }
    }
    expect(problems).toEqual([])
  })

  it('keeps shared catalogs placeholder-compatible with English', () => {
    for (const locale of SUPPORTED_LOCALES.filter((code) => code !== 'en')) {
      for (const [namespace, resources] of Object.entries(sharedResources[locale] ?? {})) {
        const source = flatten(sharedResources.en[namespace] as Record<string, unknown>)
        for (const [key, text] of flatten(resources as Record<string, unknown>)) {
          const englishText = source.get(key)
          if (englishText === undefined) continue
          expect(placeholders(text), `${locale}/${namespace}:${key}`).toEqual(placeholders(englishText))
        }
      }
    }
  })

  it('loads a language the first time it is selected', async () => {
    await i18n.changeLanguage('fr')
    await ensureLocaleLoaded('fr')

    expect(i18n.t('landing:signIn')).toBe('Se connecter')
    expect(i18n.t('status:WITHDRAWN')).toBe('Retiré')
  })
})
