/** One word of printable ASCII characters: what fits into a header and what RecognitionService takes as a key. */
const secretPattern = /^[\x21-\x7e]{1,2000}$/;

export function isSecret(text: string): boolean {
  return secretPattern.test(text);
}
