const sharp = require("sharp");

async function preprocessPage(inputPath, outputPath) {
  await sharp(inputPath)
    .grayscale()
    .normalize()
    .sharpen()
    .linear(1.15, -8)
    .png()
    .toFile(outputPath);
  return outputPath;
}

async function preprocessProductPhoto(inputPath, outputPath) {
  const rotated = sharp(inputPath).rotate();
  const meta = await rotated.metadata();
  const width = meta.width || 1200;
  const height = meta.height || 1600;
  await sharp(inputPath)
    .rotate()
    .resize({ width: Math.min(1800, Math.max(width, 1200)), withoutEnlargement: false })
    .grayscale()
    .normalize()
    .sharpen()
    .png()
    .toFile(outputPath);

  const cropPath = outputPath.replace(/\.png$/i, "-crop.png");
  const left = Math.round(width * 0.14);
  const top = Math.round(height * 0.22);
  const cropWidth = Math.max(40, Math.round(width * 0.72));
  const cropHeight = Math.max(40, Math.round(height * 0.46));
  await sharp(inputPath)
    .rotate()
    .extract({
      left: Math.min(left, Math.max(0, width - cropWidth)),
      top: Math.min(top, Math.max(0, height - cropHeight)),
      width: Math.min(cropWidth, width),
      height: Math.min(cropHeight, height),
    })
    .resize({ width: 1800 })
    .grayscale()
    .normalize()
    .sharpen()
    .png()
    .toFile(cropPath);

  const stats = await sharp(outputPath).stats();
  const stdev = stats.channels[0]?.stdev || 0;
  return { outputPath, cropPath, blurry: stdev < 18, stdev };
}

async function loadGrayRaw(imagePath) {
  const { data, info } = await sharp(imagePath)
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

module.exports = { preprocessPage, preprocessProductPhoto, loadGrayRaw };
