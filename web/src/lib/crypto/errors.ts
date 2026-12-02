export type CryptoErrorCode =
  | "bad-shard"
  | "same-shard"
  | "parts-dont-fit"
  | "bad-backup"
  | "wrong-password"
  | "weak-password"
  | "no-webcrypto";

/** `message` is the exact copy the UI shows (requirements 5 and 5a). */
export class CryptoError extends Error {
  readonly code: CryptoErrorCode;
  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.name = "CryptoError";
    this.code = code;
  }
}

export const COPY = {
  badShard: "That doesn't look like a DeadBolt shard.",
  sameShard: "You need two different shards.",
  partsDontFit: "The parts don't fit. That shard belongs to another vault.",
  badBackup: "That's not a sealed DeadBolt backup. They start with DBB2- (or DBB1- for older ones).",
  wrongPassword: "Wrong password, or that backup belongs to another vault.",
  weakPassword: "Use at least 10 characters. There is no password reset.",
  noWebCrypto: "This browser is too old for WebCrypto.",
} as const;
