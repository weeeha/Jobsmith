/**
 * One value from the address, or the fallback when it is missing or not one of
 * the allowed values. A repeated key (`?stage=a&stage=b`) reads its first value.
 */
export function pickParam<T extends string>(value: string | string[] | undefined, allowed: readonly T[], fallback: T): T {
  const first = Array.isArray(value) ? value[0] : value;
  return first !== undefined && (allowed as readonly string[]).includes(first) ? (first as T) : fallback;
}
