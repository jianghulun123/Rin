import { describe, expect, test } from "bun:test";
import { sha256Hex, leadingZeroBits } from "../sha256";
import { solveOnMainThread } from "../solver";

function fromHex(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function webCryptoDigest(challenge: string, nonce: number): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${challenge}:${nonce}`),
  );
  return new Uint8Array(digest);
}

describe("sha256", () => {
  test("matches standard vectors", () => {
    expect(sha256Hex(new Uint8Array())).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  test("matches WebCrypto for multi-block input", async () => {
    const input = new TextEncoder().encode("x".repeat(200));
    const expected = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
    expect(fromHex(sha256Hex(input))).toEqual(expected);
  });

  test("counts leading zero bits", () => {
    expect(leadingZeroBits(new Uint8Array([0x00, 0x01]))).toBe(15);
    expect(leadingZeroBits(new Uint8Array([0x80]))).toBe(0);
  });
});

describe("main-thread solver", () => {
  test("finds a nonce that satisfies the difficulty", async () => {
    const challenge = "test-challenge";
    const difficulty = 8;
    const nonce = await solveOnMainThread(challenge, difficulty);

    expect(leadingZeroBits(await webCryptoDigest(challenge, nonce))).toBeGreaterThanOrEqual(difficulty);
  });
});
