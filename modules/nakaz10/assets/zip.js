(function (global) {
  'use strict';

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  var textEncoder = new TextEncoder();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toUint8Array(data) {
    if (data instanceof Uint8Array) {
      return data;
    }
    if (typeof data === 'string') {
      return textEncoder.encode(data);
    }
    if (data instanceof ArrayBuffer) {
      return new Uint8Array(data);
    }
    return new Uint8Array(0);
  }

  function concatUint8Arrays(chunks) {
    var total = 0;
    for (var i = 0; i < chunks.length; i++) {
      total += chunks[i].length;
    }
    var result = new Uint8Array(total);
    var offset = 0;
    for (var j = 0; j < chunks.length; j++) {
      result.set(chunks[j], offset);
      offset += chunks[j].length;
    }
    return result;
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream !== 'function' || bytes.length < 128) {
      return null;
    }
    try {
      var cs = new CompressionStream('deflate-raw');
      var writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();

      var reader = cs.readable.getReader();
      var chunks = [];
      while (true) {
        var step = await reader.read();
        if (step.done) break;
        chunks.push(step.value);
      }
      var compressed = concatUint8Arrays(chunks);
      return compressed.length < bytes.length ? compressed : null;
    } catch (e) {
      return null;
    }
  }

  function getDosDateTime(date) {
    var d = date || new Date();
    var year = Math.max(1980, d.getFullYear());
    var dosTime = ((d.getHours() & 0x1f) << 11) |
      ((d.getMinutes() & 0x3f) << 5) |
      ((d.getSeconds() >> 1) & 0x1f);
    var dosDate = (((year - 1980) & 0x7f) << 9) |
      (((d.getMonth() + 1) & 0x0f) << 5) |
      (d.getDate() & 0x1f);
    return { time: dosTime, date: dosDate };
  }

  /**
   * Готує один запис архіву (кодування назви, CRC32 та паралельне стиснення).
   * @param {{name: string, data: string|Uint8Array|ArrayBuffer, store?: boolean}} entry
   * @returns {Promise<{nameBytes: Uint8Array, rawLength: number, crc: number, method: number, payload: Uint8Array}>}
   */
  async function prepareEntry(entry) {
    var nameBytes = textEncoder.encode(entry.name);
    var rawBytes = toUint8Array(entry.data);
    var crc = crc32(rawBytes);

    var deflated = entry.store ? null : await deflateRaw(rawBytes);
    var method = deflated ? 8 : 0;
    var payload = deflated || rawBytes;

    return {
      nameBytes: nameBytes,
      rawLength: rawBytes.length,
      crc: crc,
      method: method,
      payload: payload
    };
  }

  /**
   * Створює ZIP-архів (або DOCX-файл) у вигляді Blob.
   * @param {Array<{name: string, data?: string|Uint8Array|ArrayBuffer, store?: boolean, prepared?: Object}>} entries
   * @param {string} [mimeType='application/zip']
   * @returns {Promise<Blob>}
   */
  async function createZipBlob(entries, mimeType) {
    var dos = getDosDateTime(new Date());
    var preparedList = await Promise.all(entries.map(function (entry) {
      return entry.prepared ? Promise.resolve(entry.prepared) : prepareEntry(entry);
    }));

    var localParts = [];
    var centralParts = [];
    var offset = 0;

    for (var i = 0; i < preparedList.length; i++) {
      var item = preparedList[i];
      var nameBytes = item.nameBytes;
      var payload = item.payload;
      var method = item.method;
      var crc = item.crc;
      var rawLength = item.rawLength;

      // Local File Header (30 bytes + filename)
      var lfh = new Uint8Array(30 + nameBytes.length);
      var ldv = new DataView(lfh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true); // version needed
      ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      ldv.setUint16(8, method, true);
      ldv.setUint16(10, dos.time, true);
      ldv.setUint16(12, dos.date, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, payload.length, true);
      ldv.setUint32(22, rawLength, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true); // extra length
      lfh.set(nameBytes, 30);

      localParts.push(lfh, payload);

      // Central Directory File Header (46 bytes + filename)
      var cdh = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(cdh.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true); // version made by
      cdv.setUint16(6, 20, true); // version needed
      cdv.setUint16(8, 0x0800, true); // UTF-8 filename flag
      cdv.setUint16(10, method, true);
      cdv.setUint16(12, dos.time, true);
      cdv.setUint16(14, dos.date, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, payload.length, true);
      cdv.setUint32(24, rawLength, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true); // extra length
      cdv.setUint16(32, 0, true); // comment length
      cdv.setUint16(34, 0, true); // disk number start
      cdv.setUint16(36, 0, true); // internal file attrs
      cdv.setUint32(38, 0, true); // external file attrs
      cdv.setUint32(42, offset, true); // relative offset of local header
      cdh.set(nameBytes, 46);

      centralParts.push(cdh);
      offset += lfh.length + payload.length;
    }

    var centralSize = 0;
    for (var c = 0; c < centralParts.length; c++) {
      centralSize += centralParts[c].length;
    }

    // End of Central Directory (22 bytes)
    var eocd = new Uint8Array(22);
    var edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true); // disk number
    edv.setUint16(6, 0, true); // central dir start disk
    edv.setUint16(8, preparedList.length, true);
    edv.setUint16(10, preparedList.length, true);
    edv.setUint32(12, centralSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true); // comment length

    var allParts = localParts.concat(centralParts, [eocd]);
    return new Blob(allParts, { type: mimeType || 'application/zip' });
  }

  global.ZipWriter = {
    createZipBlob: createZipBlob,
    prepareEntry: prepareEntry,
    crc32: crc32
  };
})(window);
