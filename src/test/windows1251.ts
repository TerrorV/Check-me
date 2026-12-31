/** As Excel in Bulgaria saves it. */
export function inWindows1251(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([...text].map((letter) => {
    const code = letter.codePointAt(0) ?? 0;
    return code < 0x80 ? code : code >= 0x410 && code <= 0x44f ? code - 0x410 + 0xc0 : letter === '№' ? 0xb9 : 0x3f;
  }));
}
