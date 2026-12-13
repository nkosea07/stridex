export function mfaErrorKey(error: unknown): string {
  const candidate = error as { status?: unknown; isNetworkError?: unknown } | null;
  if (candidate?.isNetworkError) return 'mobile:mfa.errors.network';
  if (candidate?.status === 429) return 'mobile:mfa.errors.tooManyAttempts';
  if (candidate?.status === 400 || candidate?.status === 401) return 'mobile:mfa.errors.invalidCode';
  return 'mobile:mfa.errors.generic';
}

export function normaliseMfaCode(text: string) {
  return text.replace(/\s+/g, '');
}
