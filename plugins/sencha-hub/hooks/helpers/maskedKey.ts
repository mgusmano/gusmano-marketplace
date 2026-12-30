// Masked text input for secrets (admin keys). The Input has no password mode, so it shows one star per
// character and the real value is kept in the caller's variable. The star display is rebuilt from the
// real value each render; on input, the leading stars still present are kept and the rest is new typing.

export function maskedDisplay(secret: string): string {
  return '*'.repeat(secret.length)
}

export function applyMaskedInput(secret: string, value: string): string {
  let kept = 0
  while (kept < value.length && kept < secret.length && value[kept] === '*') kept++
  return secret.slice(0, kept) + value.slice(kept)
}
