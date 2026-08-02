import { PublicKey } from "@solana/web3.js";

/**
 * Minimal Borsh primitive reader — enough to decode the swap/liquidity
 * instruction args in Raydium's CPMM and CLMM Anchor IDLs (u8/u16/u32/u64/
 * u128/i64/bool/publicKey). Not a general Borsh implementation — no vecs,
 * structs, or enums, since none of the instructions this tool decodes need
 * them.
 */
export class BorshReader {
  private offset = 0;
  private buf: Buffer;

  constructor(buf: Buffer) {
    this.buf = buf;
  }

  remaining(): number {
    return this.buf.length - this.offset;
  }

  u8(): number {
    const v = this.buf.readUInt8(this.offset);
    this.offset += 1;
    return v;
  }

  u16(): number {
    const v = this.buf.readUInt16LE(this.offset);
    this.offset += 2;
    return v;
  }

  u32(): number {
    const v = this.buf.readUInt32LE(this.offset);
    this.offset += 4;
    return v;
  }

  u64(): bigint {
    const v = this.buf.readBigUInt64LE(this.offset);
    this.offset += 8;
    return v;
  }

  i64(): bigint {
    const v = this.buf.readBigInt64LE(this.offset);
    this.offset += 8;
    return v;
  }

  u128(): bigint {
    const lo = this.buf.readBigUInt64LE(this.offset);
    const hi = this.buf.readBigUInt64LE(this.offset + 8);
    this.offset += 16;
    return lo + (hi << 64n);
  }

  bool(): boolean {
    return this.u8() !== 0;
  }

  publicKey(): PublicKey {
    const v = new PublicKey(this.buf.subarray(this.offset, this.offset + 32));
    this.offset += 32;
    return v;
  }
}

export type BorshValue = number | bigint | boolean | string;

/** Reads a single IDL arg by its declared primitive type name. */
export function readByType(reader: BorshReader, type: string): BorshValue {
  switch (type) {
    case "u8":
      return reader.u8();
    case "u16":
      return reader.u16();
    case "u32":
      return reader.u32();
    case "u64":
      return reader.u64();
    case "i64":
      return reader.i64();
    case "u128":
      return reader.u128();
    case "bool":
      return reader.bool();
    case "publicKey":
      return reader.publicKey().toBase58();
    default:
      throw new Error(`Unsupported Borsh arg type: ${type}`);
  }
}
