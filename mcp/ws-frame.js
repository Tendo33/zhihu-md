/**
 * Minimal, spec-compliant RFC 6455 WebSocket framing utilities (zero external dependencies).
 * Supports 7/16/64-bit payload lengths, client masking, fragmented frames, Ping/Pong, and Close.
 */

import crypto from 'node:crypto';

export const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export const OPCODE = Object.freeze({
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xA,
});

/**
 * Compute Sec-WebSocket-Accept header for the HTTP upgrade handshake.
 * @param {string} key
 * @returns {string}
 */
export function computeAcceptKey(key) {
  return crypto
    .createHash('sha1')
    .update(String(key || '').trim() + WS_GUID)
    .digest('base64');
}

/**
 * Encode a server-to-client WebSocket frame (unmasked per RFC 6455 §5.1).
 * @param {number} opcode
 * @param {Buffer|string} payload
 * @returns {Buffer}
 */
export function encodeServerFrame(opcode, payload = Buffer.alloc(0)) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, data]);
}

/**
 * Encode a Close frame with optional numeric status code and UTF-8 reason.
 * @param {number} [code=1000]
 * @param {string} [reason='']
 * @returns {Buffer}
 */
export function encodeCloseFrame(code = 1000, reason = '') {
  const reasonBuf = Buffer.from(String(reason || ''), 'utf8');
  const payload = Buffer.alloc(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  return encodeServerFrame(OPCODE.CLOSE, payload);
}

/**
 * Encode a client-to-server masked frame (useful for tests and loopback clients).
 * @param {number} opcode
 * @param {Buffer|string} payload
 * @param {Buffer} [maskKey]
 * @returns {Buffer}
 */
export function encodeClientFrame(opcode, payload = Buffer.alloc(0), maskKey = crypto.randomBytes(4)) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    masked[i] = data[i] ^ maskKey[i & 3];
  }
  return Buffer.concat([header, maskKey, masked]);
}

/**
 * Incremental RFC 6455 frame parser that reassembles fragmented messages.
 */
export class FrameParser {
  constructor({ maxPayloadBytes = 64 * 1024 * 1024 } = {}) {
    this.buffer = Buffer.alloc(0);
    this.maxPayloadBytes = maxPayloadBytes;
    this.fragOpcode = null;
    this.fragChunks = [];
    this.fragSize = 0;
  }

  /**
   * Feed raw TCP bytes and return an array of complete decoded frames/messages.
   * @param {Buffer} chunk
   * @returns {Array<{ opcode: number, payload: Buffer }>}
   */
  push(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : Buffer.from(chunk);
    const messages = [];

    while (this.buffer.length >= 2) {
      const first = this.buffer[0];
      const second = this.buffer[1];
      const fin = Boolean(first & 0x80);
      const opcode = first & 0x0f;
      const masked = Boolean(second & 0x80);
      let payloadLen = second & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) break;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) break;
        const big = this.buffer.readBigUInt64BE(2);
        if (big > BigInt(this.maxPayloadBytes)) {
          throw new Error('WebSocket payload exceeds maximum allowed size');
        }
        payloadLen = Number(big);
        offset = 10;
      }

      if (payloadLen > this.maxPayloadBytes) {
        throw new Error('WebSocket payload exceeds maximum allowed size');
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + payloadLen) break;

      const mask = masked ? this.buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;
      const raw = Buffer.from(this.buffer.subarray(offset, offset + payloadLen));
      this.buffer = this.buffer.subarray(offset + payloadLen);

      if (mask) {
        for (let i = 0; i < raw.length; i++) raw[i] ^= mask[i & 3];
      }

      // Control frames (Close/Ping/Pong) may arrive interleaved with fragmented data frames
      if (opcode >= 0x8) {
        messages.push({ opcode, payload: raw });
        continue;
      }

      if (opcode !== OPCODE.CONTINUATION) {
        if (fin) {
          messages.push({ opcode, payload: raw });
        } else {
          this.fragOpcode = opcode;
          this.fragChunks = [raw];
          this.fragSize = raw.length;
        }
      } else if (this.fragOpcode !== null) {
        this.fragSize += raw.length;
        if (this.fragSize > this.maxPayloadBytes) {
          throw new Error('WebSocket fragmented payload exceeds maximum allowed size');
        }
        this.fragChunks.push(raw);
        if (fin) {
          messages.push({ opcode: this.fragOpcode, payload: Buffer.concat(this.fragChunks) });
          this.fragOpcode = null;
          this.fragChunks = [];
          this.fragSize = 0;
        }
      }
    }

    return messages;
  }
}
