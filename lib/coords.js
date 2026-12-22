function imageBoxToPdf(box, page) {
  const scaleX = page.pdfWidth / page.renderWidth;
  const scaleY = page.pdfHeight / page.renderHeight;
  return {
    x: box.x * scaleX,
    y: page.pdfHeight - (box.y + box.h) * scaleY,
    w: box.w * scaleX,
    h: box.h * scaleY,
  };
}

module.exports = { imageBoxToPdf };
