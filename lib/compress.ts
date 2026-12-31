import { inflateSync, deflateSync } from "node:zlib";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream } from "pdf-lib";
import sharp, { type Sharp } from "sharp";
import { PDF_TYPE, PPTX_TYPE } from "./files";

// Nearly all the weight of a PDF or a presentation is its pictures. They are
// scaled down to what a screen or a printed page can show and saved again as
// JPEG. Text, links and layout are not touched.

const MAX_SIDE = 2000;
const QUALITY = 74;
/** A picture is swapped, and a file replaced, only when it gets this much smaller. */
const WORTH_IT = 0.9;
/** Pictures below this are not worth the work. */
const SMALL = 20_000;
/** A presentation that unpacks to more than this is left alone. */
const MAX_UNPACKED = 400 * 1024 * 1024;

/** A smaller copy of the file, or null when there is none worth having. */
export async function compress(data: Uint8Array, mime: string): Promise<Uint8Array | null> {
  try {
    const smaller =
      mime === PDF_TYPE ? await compressPdf(data) : mime === PPTX_TYPE ? await compressPptx(data) : null;
    return smaller && smaller.length < data.length * WORTH_IT ? smaller : null;
  } catch (error) {
    // Locked or unusual files are stored as they came.
    console.warn("Stored a file without compressing it:", (error as Error).message);
    return null;
  }
}

/** Colours are read as they are: the file has its own colour information. */
const open = (data: Uint8Array, options = {}) =>
  sharp(data, { ignoreIcc: true, limitInputPixels: 100_000_000, ...options });

const toJpeg = (image: Sharp) =>
  image
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: QUALITY, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

// ------------------------------------------------------------------------ PDF

async function compressPdf(data: Uint8Array) {
  const pdf = await PDFDocument.load(data, { updateMetadata: false, throwOnInvalidObject: true });
  // Any change breaks a digital signature.
  const signed = pdf.context
    .enumerateIndirectObjects()
    .some(([, object]) => object instanceof PDFDict && object.has(PDFName.of("ByteRange")));
  if (signed) return null;

  for (const [ref, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const { dict, contents } = object;
    if (dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) {
      if (contents.length < SMALL) continue;
      // One odd picture should not stop the rest.
      const picture = await compressPdfImage(pdf, object).catch(() => null);
      if (picture) pdf.context.assign(ref, picture);
    } else if (!dict.has(PDFName.of("Filter")) && contents.length > 500) {
      const packed = dict.clone(pdf.context);
      packed.set(PDFName.of("Filter"), PDFName.of("FlateDecode"));
      pdf.context.assign(ref, PDFRawStream.of(packed, deflateSync(contents, { level: 9 })));
    }
  }
  const pages = pdf.getPageCount();
  const smaller = await pdf.save({ updateFieldAppearances: false });
  const check = await PDFDocument.load(smaller, { updateMetadata: false, throwOnInvalidObject: true });
  return check.getPageCount() === pages ? smaller : null;
}

async function compressPdfImage(pdf: PDFDocument, { dict, contents }: PDFRawStream) {
  const get = (key: string, from = dict) => from.lookup(PDFName.of(key));
  const number = (key: string, from = dict) => {
    const value = get(key, from);
    return value instanceof PDFNumber ? value.asNumber() : undefined;
  };
  // These give pixel values a special meaning, which JPEG would blur.
  if (["Mask", "Decode", "ImageMask", "SMaskInData"].some((key) => dict.has(PDFName.of(key)))) return null;
  if (number("BitsPerComponent") !== 8) return null;
  const width = number("Width");
  const height = number("Height");
  const channels = channelCount(get("ColorSpace"));
  if (!width || !height || !channels) return null;

  let filter = get("Filter");
  let params = get("DecodeParms");
  if (filter instanceof PDFArray) {
    if (filter.size() !== 1) return null;
    filter = filter.lookup(0);
    if (params instanceof PDFArray) params = params.lookup(0);
  }

  let image: Sharp;
  if (filter === PDFName.of("DCTDecode")) {
    if (params instanceof PDFDict) return null;
    image = open(contents);
    const found = await image.metadata();
    if (found.channels !== channels || found.width !== width || found.height !== height) return null;
  } else if (filter === PDFName.of("FlateDecode")) {
    const pixels = unpack(contents, width, height, channels, params instanceof PDFDict ? (number("Predictor", params) ?? 1) : 1);
    if (!pixels) return null;
    image = open(pixels, { raw: { width, height, channels } });
  } else return null;

  const { data, info } = await toJpeg(channels === 1 ? image.toColourspace("b-w") : image);
  if (info.channels !== channels || data.length > contents.length * WORTH_IT) return null;
  const smaller = dict.clone(pdf.context);
  smaller.set(PDFName.of("Filter"), PDFName.of("DCTDecode"));
  smaller.delete(PDFName.of("DecodeParms"));
  smaller.set(PDFName.of("Width"), PDFNumber.of(info.width));
  smaller.set(PDFName.of("Height"), PDFNumber.of(info.height));
  return PDFRawStream.of(smaller, data);
}

/** 1 for grey, 3 for RGB, null for anything else, such as CMYK or a palette. */
function channelCount(space: unknown): 1 | 3 | null {
  if (space === PDFName.of("DeviceGray")) return 1;
  if (space === PDFName.of("DeviceRGB")) return 3;
  if (!(space instanceof PDFArray)) return null;
  const kind = space.lookup(0);
  if (kind === PDFName.of("CalRGB")) return 3;
  if (kind === PDFName.of("CalGray")) return 1;
  const profile = kind === PDFName.of("ICCBased") ? space.lookup(1) : null;
  const count = profile instanceof PDFStream ? profile.dict.lookup(PDFName.of("N")) : null;
  const n = count instanceof PDFNumber ? count.asNumber() : 0;
  return n === 1 || n === 3 ? n : null;
}

/** The plain pixels of a FlateDecode picture. Null when the size does not fit. */
function unpack(contents: Uint8Array, width: number, height: number, channels: number, predictor: number) {
  const line = width * channels;
  const filtered = predictor >= 10;
  if (predictor !== 1 && !filtered) return null;
  const size = (line + (filtered ? 1 : 0)) * height;
  if (size > MAX_UNPACKED) return null;
  // Some writers add a line break at the end.
  const raw = inflateSync(contents, { maxOutputLength: size + 1024 });
  if (raw.length < size) return null;
  if (!filtered) return raw.subarray(0, size);

  // The row filters of PNG.
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) {
    const from = y * (line + 1);
    const type = raw[from];
    const to = y * line;
    for (let x = 0; x < line; x++) {
      const left = x >= channels ? out[to + x - channels] : 0;
      const up = y ? out[to + x - line] : 0;
      let add = 0;
      if (type === 1) add = left;
      else if (type === 2) add = up;
      else if (type === 3) add = (left + up) >> 1;
      else if (type === 4) {
        const corner = x >= channels && y ? out[to + x - line - channels] : 0;
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (type !== 0) return null;
      out[to + x] = raw[from + 1 + x] + add;
    }
  }
  return out;
}

// ----------------------------------------------------------------------- PPTX

/** Sound and video, which packing cannot shrink. */
const PACKED = /\.(mp4|m4v|mov|m4a|mp3|wmv)$/i;

async function compressPptx(data: Uint8Array) {
  let unpacked = 0;
  const files = unzipSync(data, {
    filter: ({ originalSize }) => {
      unpacked += originalSize;
      if (unpacked > MAX_UNPACKED) throw new Error("unpacks to too much");
      return true;
    },
  });
  if (!files["[Content_Types].xml"] || !files["ppt/presentation.xml"]) throw new Error("not a presentation");
  // Any change breaks a digital signature.
  if (Object.keys(files).some((path) => path.startsWith("_xmlsignatures/"))) return null;

  let types = strFromU8(files["[Content_Types].xml"]);
  /** Old picture name to new, for PNG that became JPEG. */
  const renamed = new Map<string, string>();
  const result: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    const picture = /^ppt\/media\/([^/]+)\.(png|jpe?g)$/i.exec(path);
    const smaller =
      picture && content.length >= SMALL
        ? await compressPicture(content, !types.includes(`"/${path}"`)).catch(() => null)
        : null;
    if (!picture || !smaller) result[path] = content;
    else if (smaller.format === "same") result[path] = smaller.data;
    else {
      const name = `${picture[1]}-${picture[2].toLowerCase()}.jpeg`;
      if (files[`ppt/media/${name}`]) {
        result[path] = content;
        continue;
      }
      renamed.set(`${picture[1]}.${picture[2]}`, name);
      result[`ppt/media/${name}`] = smaller.data;
    }
  }

  if (renamed.size) {
    if (!/<Default[^>]*Extension="jpeg"/i.test(types)) {
      types = types.replace(/<Types[^>]*>/, '$&<Default Extension="jpeg" ContentType="image/jpeg"/>');
      result["[Content_Types].xml"] = strToU8(types);
    }
    for (const path of Object.keys(result)) {
      if (!path.endsWith(".rels")) continue;
      const links = strFromU8(result[path]);
      const updated = links.replace(/(Target="[^"]*\/media\/)([^"/]+)"/g, (all, start, name) =>
        renamed.has(name) ? `${start}${renamed.get(name)}"` : all,
      );
      if (updated !== links) result[path] = strToU8(updated);
    }
  }

  const packed: Zippable = {};
  for (const [path, content] of Object.entries(result)) {
    packed[path] = [content, { level: PACKED.test(path) ? 0 : 9 }];
  }
  return zipSync(packed);
}

async function compressPicture(content: Uint8Array, mayRename: boolean) {
  const image = open(content);
  const { format, orientation, space } = await image.metadata();
  if (space === "cmyk") return null;
  if (format === "jpeg") {
    if (orientation && orientation > 1) return null;
    const { data } = await toJpeg(image.keepIccProfile());
    return data.length < content.length * WORTH_IT ? { format: "same" as const, data } : null;
  }
  if (format !== "png") return null;
  if (mayRename && (await image.stats()).isOpaque) {
    const { data } = await toJpeg(open(content).removeAlpha());
    if (data.length < content.length * 0.6) return { format: "jpeg" as const, data };
  }
  const data = await open(content)
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();
  return data.length < content.length * WORTH_IT ? { format: "same" as const, data } : null;
}
