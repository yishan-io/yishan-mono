import { nativeImage } from "electron";
import type { ScaleDownPng } from "./pageSession";

/** Scales a PNG (base64) down to `maxWidth` when it is wider, keeping its aspect ratio. */
export const scaleDownPng: ScaleDownPng = (data, maxWidth) => {
  let image = nativeImage.createFromBuffer(Buffer.from(data, "base64"));
  if (image.getSize().width > maxWidth)
    image = image.resize({ width: Math.max(1, Math.floor(maxWidth)), quality: "good" });
  const { width, height } = image.getSize();
  return { data: image.toPNG().toString("base64"), width, height };
};
