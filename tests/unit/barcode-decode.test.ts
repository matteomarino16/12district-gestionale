import { it, expect } from "vitest";
import { BinaryBitmap, HybridBinarizer, MultiFormatReader, RGBLuminanceSource, DecodeHintType, BarcodeFormat } from "@zxing/library";
import { code128Bars } from "@/lib/barcode/code128";

function decode(text: string) {
  const scale = 3;
  const { bars, width } = code128Bars(text);
  const w = width * scale, h = 60;
  const lum = new Uint8ClampedArray(w * h).fill(255);
  for (const b of bars) for (let y = 0; y < h; y++) for (let x = b.x * scale; x < (b.x + b.w) * scale; x++) lum[y * w + x] = 0;
  const reader = new MultiFormatReader();
  const hints = new Map(); hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]); hints.set(DecodeHintType.TRY_HARDER, true);
  return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, w, h))), hints).getText();
}

it("i barcode generati vengono letti da uno scanner Code 128", () => {
  for (const t of ["2000000000046", "2000000000091", "123456", "12345", "000001", "ABC-xyz 12", "FW-1001", "8001234567890", " !~"]) expect(decode(t)).toBe(t);
});
