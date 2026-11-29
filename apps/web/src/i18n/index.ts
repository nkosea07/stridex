import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import {
  FALLBACK_LOCALE,
  SHARED_NAMESPACES,
  SUPPORTED_LOCALES,
  sharedResources,
} from '@race-tracker/i18n'
import { appNamespaceNames, appNamespaces, loadAppNamespaces } from './resources'

export const i18nNamespaces = [...SHARED_NAMESPACES, ...appNamespaceNames]

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [
      locale,
      locale === FALLBACK_LOCALE ? { ...sharedResources[locale], ...appNamespaces } : { ...sharedResources[locale] },
    ])),
    supportedLngs: SUPPORTED_LOCALES,
    fallbackLng: FALLBACK_LOCALE,
    defaultNS: 'common',
    fallbackNS: 'common',
    ns: i18nNamespaces,
    interpolation: { escapeValue: false },
    react: { bindI18nStore: 'added' },
    initImmediate: false,
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'race_tracker_language',
      caches: ['localStorage'],
    },
  })

const localeLoads = new Map<string, Promise<void>>([[FALLBACK_LOCALE, Promise.resolve()]])

export function ensureLocaleLoaded(language: string | undefined): Promise<void> {
  const locale = language?.split('-')[0]
  if (!locale || !SUPPORTED_LOCALES.includes(locale)) return Promise.resolve()
  const pending = localeLoads.get(locale)
  if (pending) return pending
  const load = loadAppNamespaces(locale)
    .then((bundles) => {
      for (const [namespace, resources] of Object.entries(bundles)) {
        i18n.addResourceBundle(locale, namespace, resources, true, true)
      }
    })
    .catch(() => {
      localeLoads.delete(locale)
    })
  localeLoads.set(locale, load)
  return load
}

i18n.on('languageChanged', (lng) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng
  }
  void ensureLocaleLoaded(lng)
})

void ensureLocaleLoaded(i18n.resolvedLanguage ?? i18n.language)

if (typeof document !== 'undefined') {
  document.documentElement.lang = i18n.resolvedLanguage ?? i18n.language ?? 'en'
}

export default i18n
