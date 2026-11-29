/** The bytes of hex or Base64 text, `undefined` when it isn't valid. */
export function parseBinary(text: string, encoding: "hex" | "base64"): ArrayBuffer | undefined {
  try {
    if (encoding === "base64") return Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
    const hex = text.replace(/\s+/g, "");
    if (/^(?:[\da-f]{2})*$/i.test(hex))
      return Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16)).buffer;
  } catch {}
}

const previewBytes = 64;

/** The hex of the first bytes, like `48 65 6c 6c 6f`. */
export function toHex(data: ArrayBuffer): string {
  let out = "";
  for (const byte of new Uint8Array(data, 0, Math.min(data.byteLength, previewBytes)))
    out += `${byte.toString(16).padStart(2, "0")} `;
  return data.byteLength > previewBytes ? `${out}…` : out.trimEnd();
}
