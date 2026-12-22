const store = require("./store");

async function repairProductUnits(pdfId) {
  return store.repairProducts(pdfId);
}

module.exports = { repairProductUnits };
