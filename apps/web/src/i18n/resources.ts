// Auto-loads every app catalog under ./locales/<locale> as an i18next namespace, so adding a
// namespace or a language is just adding JSON files (no code changes here). English is bundled as
// the fallback; other languages are fetched when first used.
const englishCatalogs = import.meta.glob('./locales/en/*.json', { eager: true }) as Record<
  string,
  { default: Record<string, unknown> }
>

const otherCatalogs = import.meta.glob(['./locales/*/*.json', '!./locales/en/*.json']) as Record<
  string,
  () => Promise<{ default: Record<string, unknown> }>
>

function namespaceOf(filePath: string) {
  return filePath.slice(filePath.lastIndexOf('/') + 1, -'.json'.length)
}

function localeOf(filePath: string) {
  const parts = filePath.split('/')
  return parts[parts.length - 2]
}

export const appNamespaces: Record<string, Record<string, unknown>> = {}
for (const [filePath, mod] of Object.entries(englishCatalogs)) {
  appNamespaces[namespaceOf(filePath)] = mod.default
}

export const appNamespaceNames = Object.keys(appNamespaces)

export async function loadAppNamespaces(locale: string): Promise<Record<string, Record<string, unknown>>> {
  const entries = await Promise.all(
    Object.entries(otherCatalogs)
      .filter(([filePath]) => localeOf(filePath) === locale)
      .map(async ([filePath, load]) => [namespaceOf(filePath), (await load()).default] as const),
  )
  return Object.fromEntries(entries)
}
