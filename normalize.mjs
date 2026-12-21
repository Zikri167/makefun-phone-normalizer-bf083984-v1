import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// The 46 calling codes as (code, info) pairs. In info, bit L (6..11) is set
// when a national number of L digits is allowed; bit 12 marks a trunk 0 that
// is dropped, bit 13 Italy (a leading 0 is kept), bit 14 the +1 plan (the
// national number must start with 2..9).
const TABLE = [
  1, 17408, 20, 5888, 27, 4608, 30, 1024, 31, 4608, 32, 4864, 33, 4608,
  34, 512, 39, 12224, 40, 4608, 41, 4608, 44, 5632, 45, 256, 46, 4992,
  47, 256, 48, 512, 49, 8128, 51, 4864, 52, 1024, 55, 7168, 56, 512,
  60, 5888, 61, 4608, 64, 5888, 65, 256, 66, 4864, 81, 5632, 82, 5888,
  84, 5632, 86, 7168, 90, 5120, 91, 5120, 92, 5632, 94, 4608, 212, 4608,
  234, 5376, 254, 4608, 351, 512, 353, 4992, 380, 4608, 420, 512, 852, 256,
  886, 4864, 966, 4608, 971, 4864, 972, 4864,
];
const two = new Uint16Array(100);
const three = new Uint16Array(1000);
let one = 0;
for (let i = 0; i < TABLE.length; i += 2) {
  const code = TABLE[i];
  if (code < 10) one = TABLE[i + 1];
  else if (code < 100) two[code] = TABLE[i + 1];
  else three[code] = TABLE[i + 1];
}

// Byte classes for the scan: 1 noise, 2 plus, 3 letter or # (extension
// tail), 0 anything else. Digits are recognised by range before this.
const cls = new Uint8Array(128);
for (const c of [32, 9, 45, 46, 47, 40, 41]) cls[c] = 1;
cls[43] = 2;
cls[35] = 3;
for (let c = 65; c <= 90; c++) cls[c] = 3;
for (let c = 97; c <= 122; c++) cls[c] = 3;
const INV = new Uint8Array([73, 78, 86, 65, 76, 73, 68, 10]); // "INVALID\n"

const name = readdirSync("/input")[0];
const buf = readFileSync("/input/" + name);
const n = buf.length;
// The longest answer an input byte can produce is an empty line's
// "INVALID\n", eight bytes for its one LF, so this always fits.
const out = Buffer.allocUnsafe(n * 8 + 16);
let o = 0;
const dig = new Uint8Array(24); // digits of the current line, reused
let pos = 0;

while (pos < n) {
  const lf = buf.indexOf(10, pos);
  let end = lf < 0 ? n : lf;
  if (end > pos && buf[end - 1] === 13) end--; // CR of a CR LF ending

  let nd = 0; // digits collected
  let plus = 0;
  let bad = 0;
  for (let j = pos; j < end; j++) {
    const b = buf[j];
    if (b >= 48 && b <= 57) {
      if (nd < 24) dig[nd] = b; // keep the digit byte itself for output
      nd++;
    } else if (cls[b] === 1) {
      // noise: space, tab, hyphen, dot, slash, brackets
    } else if (cls[b] === 2) {
      if (plus || nd > 0) bad = 1;
      plus = 1;
    } else if (cls[b] === 3) {
      // First letter or #: the rest of the line must be an extension,
      // marker + blanks + 1..6 digits + blanks, and is then dropped.
      let m = 0; // marker length
      if (b === 35) m = 1;
      else if ((b | 32) === 120) m = 1; // x
      else if (
        (b | 32) === 101 && j + 3 <= end &&
        (buf[j + 1] | 32) === 120 && (buf[j + 2] | 32) === 116
      ) {
        // starts with ext: extension and ext. are longer markers
        if (
          j + 9 <= end &&
          (buf[j + 3] | 32) === 101 && (buf[j + 4] | 32) === 110 &&
          (buf[j + 5] | 32) === 115 && (buf[j + 6] | 32) === 105 &&
          (buf[j + 7] | 32) === 111 && (buf[j + 8] | 32) === 110
        ) m = 9;
        else if (j + 3 < end && buf[j + 3] === 46) m = 4;
        else m = 3;
      }
      if (m === 0) bad = 1;
      else {
        let k = j + m;
        while (k < end && (buf[k] === 32 || buf[k] === 9)) k++;
        let dc = 0;
        while (k < end && buf[k] >= 48 && buf[k] <= 57) { k++; dc++; }
        while (k < end && (buf[k] === 32 || buf[k] === 9)) k++;
        if (dc < 1 || dc > 6 || k !== end) bad = 1;
      }
      break;
    } else bad = 1;
  }

  // s = index in dig where the calling code starts; -1 settles INVALID.
  // pre = 49 ('1') for a bare ten-digit North American number.
  let s = -1;
  let pre = 0;
  let codeLen = 0;
  let ns = 0; // index where the national number starts
  if (!bad && nd > 0 && nd <= 18) {
    if (!plus && dig[0] === 48) {
      if (nd >= 2 && dig[1] === 48) s = 2;
      else if (nd >= 3 && dig[1] === 49 && dig[2] === 49) s = 3;
    } else if (!plus && nd === 10 && dig[0] >= 50) {
      s = 0;
      ns = 0;
      pre = 49;
    } else s = 0;

    if (s >= 0 && !pre) {
      const r = nd - s;
      let info = 0;
      if (r > 0 && dig[s] === 49) {
        codeLen = 1;
        info = one;
      } else if (r >= 2) {
        const v = (dig[s] - 48) * 10 + dig[s + 1] - 48;
        info = two[v];
        codeLen = 2;
        if (!info && r >= 3) {
          info = three[v * 10 + dig[s + 2] - 48];
          codeLen = 3;
        }
      }
      if (!info) s = -1;
      else {
        ns = s + codeLen;
        if ((info & 4096) && ns < nd && dig[ns] === 48) ns++; // trunk 0
        const len = nd - ns;
        if (len < 1 || len > 11 || ((info >> len) & 1) === 0) s = -1;
        else if (dig[ns] === 48 && !(info & 8192)) s = -1;
        else if ((info & 16384) && dig[ns] < 50) s = -1;
      }
    }
  }

  if (s < 0) {
    out.set(INV, o);
    o += 8;
  } else {
    out[o++] = 43;
    if (pre) out[o++] = pre;
    for (let k = s; k < s + codeLen; k++) out[o++] = dig[k];
    for (let k = ns; k < nd; k++) out[o++] = dig[k];
    out[o++] = 10;
  }
  pos = lf < 0 ? n : lf + 1;
}

const id = name.endsWith(".in") ? name.slice(0, -3) : name;
writeFileSync("/output/" + id + ".out", out.subarray(0, o));
