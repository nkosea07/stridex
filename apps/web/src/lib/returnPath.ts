const SAFE_RETURN_PATHS = [
  /^\/race\/[^/]+$/,
  /^\/race\/[^/]+\/athlete\/[^/]+$/,
  /^\/events\/[^/]+$/,
  /^\/tickets$/,
  /^\/tickets\/orders\/[^/]+$/,
]

export function getSafePublicReturnPath(value: unknown) {
  if (typeof value !== 'string') return undefined
  if (!value.startsWith('/') || value.startsWith('//')) return undefined

  const path = value.split(/[?#]/, 1)[0]
  return SAFE_RETURN_PATHS.some((pattern) => pattern.test(path)) ? value : undefined
}
